#!/usr/bin/env bash
set -euo pipefail

DB="${BACKUP_DB_NAME:-${MYSQL_DATABASE:-cipa}}"
PRIMARY_DIR="/backups/primary"
SECONDARY_DIR="/backups/secondary"
PREFIX="${BACKUP_SECONDARY_S3_PREFIX:-db-backups/}"

mkdir -p "$SECONDARY_DIR"
# Wait briefly for primary to finish writing its first dump + checksum on startup.
for i in $(seq 1 30); do
  LATEST="$(ls -1t "$PRIMARY_DIR"/${DB}-*.sql.gz 2>/dev/null | head -n1 || true)"
  if [ -n "$LATEST" ] && [ -f "$LATEST.sha256" ]; then break; fi
  sleep 2
done
if [ -z "$LATEST" ] || [ ! -f "$LATEST.sha256" ]; then
  echo "[secondary] no primary dump with checksum found yet"; exit 0
fi
BASE="$(basename "$LATEST")"
cp -f "$LATEST" "$PRIMARY_DIR/$BASE.sha256" "$SECONDARY_DIR/"

echo "[secondary] verifying checksum for $BASE"
(cd "$SECONDARY_DIR" && sha256sum -c "$BASE.sha256")

# mirror to S3/MinIO (same envs as app) when configured
if [ -n "${S3_BUCKET:-}" ] && [ -n "${S3_ACCESS_KEY_ID:-}" ]; then
  ENDPOINT_FLAG=()
  if [ -n "${S3_ENDPOINT:-}" ]; then ENDPOINT_FLAG=(--endpoint-url "${S3_ENDPOINT}"); fi
  export AWS_ACCESS_KEY_ID="$S3_ACCESS_KEY_ID"
  export AWS_SECRET_ACCESS_KEY="$S3_SECRET_ACCESS_KEY"
  export AWS_DEFAULT_REGION="${S3_REGION:-us-east-1}"
  # shortcut: aws-cli path-style toggle is env/config dependent; MinIO works with endpoint+path-style bucket URLs.
  # shortcut: for MinIO set S3_FORCE_PATH_STYLE=true (and endpoint); for AWS leave endpoint empty.
  echo "[secondary] mirroring to s3://$S3_BUCKET/$PREFIX (force_path_style=${S3_FORCE_PATH_STYLE:-false})"
  if [ "${S3_FORCE_PATH_STYLE:-false}" = "true" ] && [ -n "${S3_ENDPOINT:-}" ]; then
    aws "${ENDPOINT_FLAG[@]}" s3api put-object --bucket "$S3_BUCKET" --key "${PREFIX}${BASE}" --body "$SECONDARY_DIR/$BASE" --no-cli-pager >/dev/null
    aws "${ENDPOINT_FLAG[@]}" s3api put-object --bucket "$S3_BUCKET" --key "${PREFIX}${BASE}.sha256" --body "$SECONDARY_DIR/$BASE.sha256" --no-cli-pager >/dev/null
  else
    aws "${ENDPOINT_FLAG[@]}" s3 cp "$SECONDARY_DIR/$BASE" "s3://$S3_BUCKET/${PREFIX}${BASE}" --no-progress
    aws "${ENDPOINT_FLAG[@]}" s3 cp "$SECONDARY_DIR/$BASE.sha256" "s3://$S3_BUCKET/${PREFIX}${BASE}.sha256" --no-progress
  fi
else
  echo "[secondary] S3 not configured; local secondary copy only"
fi
echo "[secondary] ok $BASE"
