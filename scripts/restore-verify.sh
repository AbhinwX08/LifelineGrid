#!/usr/bin/env bash
# Lifeline Grid — PostgreSQL Backup Checksum & Disposable Restore Verification Script
# Verifies SHA-256 integrity, restores into a DISPOSABLE target database, and validates
# schema_migrations and core table counts.
#
# USAGE:
#   RESTORE_TARGET_DATABASE_URL="postgresql://user:pass@host:5432/lifeline_restore_verify" \
#     ./scripts/restore-verify.sh ./backups/lifeline_grid_YYYYMMDDTHHMMSSZ.dump
#   ./scripts/restore-verify.sh --help
#
# SAFETY:
#   Refuses to run when TARGET URL looks like production unless ALLOW_RESTORE_INTO_TARGET=YES.
#   Always restore into a fresh disposable clone, NEVER over a live primary database.

set -euo pipefail

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  cat <<'EOF'
Usage: RESTORE_TARGET_DATABASE_URL="postgresql://..." ./scripts/restore-verify.sh <archive.dump>

Performs:
  1. SHA-256 checksum verification (expects <archive.dump>.sha256 alongside archive).
  2. pg_restore into a clean disposable PostgreSQL 16 + PostGIS 3.4 database.
  3. Verification queries for schema_migrations and key domain tables.
EOF
  exit 0
fi

ARCHIVE="${1:-}"
if [[ -z "${ARCHIVE}" || ! -f "${ARCHIVE}" ]]; then
  echo "ERROR: Provide an existing .dump archive path." >&2
  exit 1
fi

if [[ -z "${RESTORE_TARGET_DATABASE_URL:-}" ]]; then
  echo "ERROR: RESTORE_TARGET_DATABASE_URL must be set to a disposable database." >&2
  exit 1
fi

if [[ "${RESTORE_TARGET_DATABASE_URL}" =~ prod|primary ]] && [[ "${ALLOW_RESTORE_INTO_TARGET:-}" != "YES" ]]; then
  echo "SAFETY BLOCK: Target URL contains prod/primary. Refusing without ALLOW_RESTORE_INTO_TARGET=YES." >&2
  exit 1
fi

for cmd in pg_restore psql; do
  if ! command -v "${cmd}" >/dev/null 2>&1; then
    echo "ERROR: ${cmd} is not installed on this host." >&2
    exit 1
  fi
done

CHECKSUM_FILE="${ARCHIVE}.sha256"
if [[ ! -f "${CHECKSUM_FILE}" ]]; then
  echo "ERROR: Missing checksum file ${CHECKSUM_FILE}." >&2
  exit 1
fi

echo "Verifying SHA-256 checksum..."
if command -v sha256sum >/dev/null 2>&1; then
  sha256sum --check "${CHECKSUM_FILE}"
else
  shasum -a 256 --check "${CHECKSUM_FILE}"
fi

echo "Restoring archive into disposable target database..."
pg_restore \
  --clean \
  --if-exists \
  --no-owner \
  --no-acl \
  --exit-on-error \
  --dbname="${RESTORE_TARGET_DATABASE_URL}" \
  "${ARCHIVE}"

echo "Running post-restore integrity queries..."
psql "${RESTORE_TARGET_DATABASE_URL}" -v ON_ERROR_STOP=1 -c "
  SELECT 'schema_migrations' AS table_name, COUNT(*) AS row_count FROM schema_migrations
  UNION ALL SELECT 'organizations', COUNT(*) FROM organizations
  UNION ALL SELECT 'hospitals', COUNT(*) FROM hospitals
  UNION ALL SELECT 'ambulances', COUNT(*) FROM ambulances
  UNION ALL SELECT 'care_missions', COUNT(*) FROM care_missions
  UNION ALL SELECT 'referral_requests', COUNT(*) FROM referral_requests
  UNION ALL SELECT 'mission_events', COUNT(*) FROM mission_events;
"

echo "PostGIS extension check:"
psql "${RESTORE_TARGET_DATABASE_URL}" -v ON_ERROR_STOP=1 -c "
  SELECT extname, extversion FROM pg_extension WHERE extname IN ('pgcrypto', 'postgis');
"

echo "Restore verification succeeded."
