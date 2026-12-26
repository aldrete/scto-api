#!/usr/bin/env bash
set -euo pipefail

MODE="${BACKUP_MODE:-primary}"
CRON="${BACKUP_CRON_PRIMARY:-0 2 * * *}"
SCRIPT="/usr/local/bin/backup-primary.sh"
if [ "$MODE" = "secondary" ]; then
  CRON="${BACKUP_CRON_SECONDARY:-30 2 * * *}"
  SCRIPT="/usr/local/bin/backup-secondary.sh"
fi

# run once on start (best-effort) then schedule
"$SCRIPT" || echo "[$MODE] initial run failed (will retry on schedule)" >&2

# simple cron loop (portable, no crond dependency)
while true; do
  # sleep until next minute boundary, then check cron-like hour/minute
  sleep 30
  now_h=$(date -u +%H)
  now_m=$(date -u +%M)
  # supports "M H * * *" only (daily) - sufficient for v1
  cron_m=$(echo "$CRON" | awk '{print $1}')
  cron_h=$(echo "$CRON" | awk '{print $2}')
  if [ "$now_h" = "$(printf '%02d' "$cron_h")" ] && [ "$now_m" = "$(printf '%02d' "$cron_m")" ]; then
    "$SCRIPT" || echo "[$MODE] scheduled run failed" >&2
    sleep 61
  fi
done
