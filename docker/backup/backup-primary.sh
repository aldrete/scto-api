#!/usr/bin/env bash
set -euo pipefail

DB="${BACKUP_DB_NAME:-${MYSQL_DATABASE:-cipa}}"
HOST="${MYSQL_HOST:-mysql}"
USER="root"
PASS="${MYSQL_ROOT_PASSWORD:?MYSQL_ROOT_PASSWORD required}"
OUT_DIR="/backups/primary"
HOST_DIR="/backups/primary-host"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
TS="$(date -u +%Y%m%dT%H%M%SZ)"
FILE="$OUT_DIR/${DB}-${TS}.sql.gz"

mkdir -p "$OUT_DIR" "$HOST_DIR"
echo "[primary] dumping $DB to $FILE"
MYSQL_PWD="$PASS" mysqldump --host="$HOST" --user="$USER" \
  --single-transaction --routines --triggers --databases "$DB" | gzip > "$FILE"
# checksum with basename only, so verification works from any mounted directory
(cd "$OUT_DIR" && sha256sum "$(basename "$FILE")" > "$(basename "$FILE").sha256")

# host-visible copy (must succeed so operators can see/restore it)
cp -f "$FILE" "$FILE.sha256" "$HOST_DIR/"

# retention
find "$OUT_DIR" -type f -name "${DB}-*.sql.gz*" -mtime +"$RETENTION_DAYS" -delete || true
find "$HOST_DIR" -type f -name "${DB}-*.sql.gz*" -mtime +"$RETENTION_DAYS" -delete || true
echo "[primary] ok $FILE"
