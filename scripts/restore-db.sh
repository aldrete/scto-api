#!/usr/bin/env bash
set -euo pipefail

# Usage: ./scripts/restore-db.sh ./backups/primary/scto-YYYYMMDDTHHMMSSZ.sql.gz  (from this repo root)
DUMP="${1:-}"
if [ -z "$DUMP" ] || [ ! -f "$DUMP" ]; then
  echo "Usage: $0 <dump.sql.gz>" >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# monorepo: <root>/api/scripts/restore-db.sh ; standalone: <root>/scripts/restore-db.sh
if [ -f "$SCRIPT_DIR/../../pnpm-workspace.yaml" ]; then
  ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
else
  ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
fi
cd "$ROOT_DIR"

# Load only required vars (avoid exporting unrelated secrets into this shell).
if [ -f .env ]; then
  MYSQL_ROOT_PASSWORD="${MYSQL_ROOT_PASSWORD:-$(grep -E '^MYSQL_ROOT_PASSWORD=' .env | tail -n1 | cut -d= -f2-)}"
  MYSQL_PORT="${MYSQL_PORT:-$(grep -E '^MYSQL_PORT=' .env | tail -n1 | cut -d= -f2-)}"
  PROXY_PORT="${PROXY_PORT:-$(grep -E '^PROXY_PORT=' .env | tail -n1 | cut -d= -f2-)}"
  BACKUP_DB_NAME="${BACKUP_DB_NAME:-$(grep -E '^BACKUP_DB_NAME=' .env | tail -n1 | cut -d= -f2-)}"
  MYSQL_DATABASE="${MYSQL_DATABASE:-$(grep -E '^MYSQL_DATABASE=' .env | tail -n1 | cut -d= -f2-)}"
fi
DB="${BACKUP_DB_NAME:-${MYSQL_DATABASE:-cipa}}"
PORT="${MYSQL_PORT:-3306}"
PASS="${MYSQL_ROOT_PASSWORD:?MYSQL_ROOT_PASSWORD required}"

echo "==> Verify checksum (if present)"
if [ -f "$DUMP.sha256" ]; then (cd "$(dirname "$DUMP")" && sha256sum -c "$(basename "$DUMP").sha256"); fi

echo "==> Stop writers (api/backups)"
docker compose stop api db-backup-primary db-backup-secondary || true

echo "==> Restoring $DUMP into $DB on 127.0.0.1:$PORT"
gunzip -c "$DUMP" | docker compose exec -T -e MYSQL_PWD="$PASS" mysql mysql --host=127.0.0.1 --user=root

echo "==> Start services"
docker compose start api db-backup-primary db-backup-secondary

echo "==> Smoke check"
curl -fsS "http://127.0.0.1:${API_PORT:-${PROXY_PORT:-3000}}/api/v1/health" || echo "health check failed (service may still be starting)" >&2
echo "Restore complete. For PITR, replay binlog manually (see docs/backup-restore.md)."
