#!/usr/bin/env bash
set -euo pipefail

# Restores a timestamped OpenWA PostgreSQL + session volume backup.
# Usage: ./scripts/restore.sh ./backups/openwa-db-YYYYMMDDTHHMMSSZ.sql.gz ./backups/openwa-sessions-YYYYMMDDTHHMMSSZ.tar.gz
if [ "$#" -ne 2 ]; then
  echo "Usage: $0 <db-backup.sql.gz> <sessions-backup.tar.gz>"
  exit 1
fi

DB_BACKUP="$1"
SESSION_BACKUP="$2"

test -f "$DB_BACKUP" || { echo "Missing DB backup: $DB_BACKUP"; exit 1; }
test -f "$SESSION_BACKUP" || { echo "Missing session backup: $SESSION_BACKUP"; exit 1; }

echo "Stopping openwa-api before restore..."
docker compose stop openwa-api

echo "Restoring PostgreSQL database..."
gunzip -c "$DB_BACKUP" | docker exec -i scarvex-openwa-postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'

echo "Restoring persistent WhatsApp session volume..."
docker run --rm \
  -v openwa-gateway_openwa-sessions-data:/target \
  -v "$(pwd)/$(dirname "$SESSION_BACKUP")":/backup:ro \
  alpine:3.20 sh -c "rm -rf /target/* && tar -xzf /backup/$(basename "$SESSION_BACKUP") -C /target"

echo "Starting openwa-api..."
docker compose up -d openwa-api
echo "Restore complete. Verify health via: curl -sf http://127.0.0.1:2785/api/health"
