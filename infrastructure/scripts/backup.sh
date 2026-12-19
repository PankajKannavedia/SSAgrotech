#!/usr/bin/env bash
set -euo pipefail

# Automated PostgreSQL backup script with checksum generation.
# Usage: DATABASE_URL="postgresql://..." BACKUP_DIR="./infrastructure/backups" ./infrastructure/scripts/backup.sh

: "${DATABASE_URL:?DATABASE_URL must be set}"
# Strip Prisma-specific query parameters (e.g. ?schema=public) that pg_dump rejects.
PG_DSN="${DATABASE_URL%%\?*}"
BACKUP_DIR="${BACKUP_DIR:-./infrastructure/backups}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_FILE="${BACKUP_DIR}/ssagrotech_${TIMESTAMP}.dump"

mkdir -p "${BACKUP_DIR}"
pg_dump --format=custom --no-owner --no-acl --dbname="${PG_DSN}" --file="${OUT_FILE}"
shasum -a 256 "${OUT_FILE}" > "${OUT_FILE}.sha256"

# Optional off-host upload (recommended for production)
if [[ -n "${BACKUP_S3_URI:-}" ]]; then
  aws s3 cp "${OUT_FILE}" "${BACKUP_S3_URI}/" --sse AES256
  aws s3 cp "${OUT_FILE}.sha256" "${BACKUP_S3_URI}/" --sse AES256
fi

find "${BACKUP_DIR}" -type f \( -name "ssagrotech_*.dump" -o -name "ssagrotech_*.sha256" \) -mtime +"${RETENTION_DAYS}" -delete
echo "Backup complete: ${OUT_FILE}"
