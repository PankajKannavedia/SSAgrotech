#!/usr/bin/env bash
set -euo pipefail

# Verifies backup integrity and optionally restores into a dedicated test database.
# Usage: ./infrastructure/scripts/restore-test.sh <dump-file> [restore-database-url]

DUMP_FILE="${1:?Usage: restore-test.sh <dump-file> [restore-database-url]}"
CHECKSUM_FILE="${DUMP_FILE}.sha256"

if [[ -f "${CHECKSUM_FILE}" ]]; then
  shasum -a 256 -c "${CHECKSUM_FILE}"
else
  echo "WARNING: No checksum file found at ${CHECKSUM_FILE}"
fi

pg_restore --list "${DUMP_FILE}" > /dev/null
echo "Archive TOC readable: ${DUMP_FILE}"

if [[ -n "${2:-}" ]]; then
  RESTORE_DSN="${2%%\?*}"
  pg_restore --clean --if-exists --no-owner --no-acl --dbname="${RESTORE_DSN}" "${DUMP_FILE}"
  echo "Restore completed into target database."
fi
