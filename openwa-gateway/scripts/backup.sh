#!/usr/bin/env bash
set -euo pipefail

# Creates timestamped PostgreSQL + persistent WhatsApp session backups and keeps the last 14.
BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_COUNT="${RETENTION_COUNT:-14}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$BACKUP_DIR"

echo "[1/3] Dumping OpenWA PostgreSQL database..."
docker exec scarvex-openwa-postgres sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' \
  | gzip > "$BACKUP_DIR/openwa-db-${STAMP}.sql.gz"

echo "[2/3] Archiving persistent WhatsApp session volume (/app/data)..."
docker run --rm \
  -v openwa-gateway_openwa-sessions-data:/source:ro \
  -v "$(pwd)/$BACKUP_DIR":/backup \
  alpine:3.20 tar -czf "/backup/openwa-sessions-${STAMP}.tar.gz" -C /source .

echo "[3/3] Pruning old backups (keeping latest ${RETENTION_COUNT})..."
ls -1t "$BACKUP_DIR"/openwa-db-*.sql.gz 2>/dev/null | tail -n +$((RETENTION_COUNT + 1)) | xargs -r rm -f
ls -1t "$BACKUP_DIR"/openwa-sessions-*.tar.gz 2>/dev/null | tail -n +$((RETENTION_COUNT + 1)) | xargs -r rm -f

echo "Backup completed: ${STAMP}"
