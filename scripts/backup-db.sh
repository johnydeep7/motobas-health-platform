#!/usr/bin/env bash
# Daily PostgreSQL backup with rotation. Usage: DATABASE_URL=postgresql://... BACKUP_DIR=/var/backups/motobas ./scripts/backup-db.sh
# Cron example: 15 3 * * * cd /opt/motobas && ./scripts/backup-db.sh >> /var/log/motobas-backup.log 2>&1
set -euo pipefail
: "${DATABASE_URL:?DATABASE_URL is required}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"; KEEP_DAYS="${KEEP_DAYS:-14}"
mkdir -p "$BACKUP_DIR"
URL="${DATABASE_URL%%\?*}"   # pg_dump does not accept Prisma's ?schema= suffix
OUT="$BACKUP_DIR/motobas-$(date +%Y%m%d-%H%M%S).sql.gz"
pg_dump --no-owner --format=plain "$URL" | gzip -9 > "$OUT"
gzip -t "$OUT"
find "$BACKUP_DIR" -name 'motobas-*.sql.gz' -mtime +"$KEEP_DAYS" -delete
echo "backup ok: $OUT ($(du -h "$OUT" | cut -f1))"
# Restore test (do this regularly on a scratch database): gunzip -c FILE | psql "$SCRATCH_URL"
