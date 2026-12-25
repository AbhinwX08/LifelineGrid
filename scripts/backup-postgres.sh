#!/usr/bin/env bash
# Lifeline Grid — PostgreSQL Logical Backup Script
# Creates a compressed custom-format pg_dump archive plus SHA-256 checksum manifest.
#
# USAGE:
#   DATABASE_URL="postgresql://user:pass@host:5432/db" ./scripts/backup-postgres.sh [backup-dir]
#   ./scripts/backup-postgres.sh --help
#
# STATUS:
#   Authored and syntax-verified (bash -n). Must be tested against a live PostgreSQL 16 +
#   PostGIS 3.4 instance before staging/production use (psql/pg_dump unavailable on this host).

set -euo pipefail

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  cat <<'EOF'
Usage: DATABASE_URL="postgresql://..." ./scripts/backup-postgres.sh [backup-dir]

Environment variables:
  DATABASE_URL     Required PostgreSQL connection string (never hardcode in this script).
  RETENTION_DAYS   Optional integer; deletes archives older than N days (default: 14).
EOF
  exit 0
fi

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "ERROR: DATABASE_URL must be set." >&2
  exit 1
fi

if ! command -v pg_dump >/dev/null 2>&1; then
  echo "ERROR: pg_dump is not installed on this host." >&2
  exit 1
fi

BACKUP_DIR="${1:-./backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
ARCHIVE="${BACKUP_DIR}/lifeline_grid_${TIMESTAMP}.dump"
CHECKSUM_FILE="${ARCHIVE}.sha256"

mkdir -p "${BACKUP_DIR}"
umask 077

echo "Starting compressed logical backup -> ${ARCHIVE}"
pg_dump \
  --format=custom \
  --no-owner \
  --no-acl \
  --file="${ARCHIVE}" \
  "${DATABASE_URL}"

if command -v sha256sum >/dev/null 2>&1; then
  sha256sum "${ARCHIVE}" > "${CHECKSUM_FILE}"
else
  shasum -a 256 "${ARCHIVE}" > "${CHECKSUM_FILE}"
fi

echo "Backup complete. Checksum written to ${CHECKSUM_FILE}"

# Prune old backups when RETENTION_DAYS is a positive integer
if [[ "${RETENTION_DAYS}" =~ ^[0-9]+$ ]] && [[ "${RETENTION_DAYS}" -gt 0 ]]; then
  find "${BACKUP_DIR}" -maxdepth 1 -type f \( -name 'lifeline_grid_*.dump' -o -name 'lifeline_grid_*.dump.sha256' \) -mtime +"${RETENTION_DAYS}" -delete
fi
