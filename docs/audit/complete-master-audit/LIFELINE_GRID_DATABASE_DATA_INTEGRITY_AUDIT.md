# LIFELINE_GRID_DATABASE_DATA_INTEGRITY_AUDIT

**SQL Up-Migrations:** `14` (`0000`–`0013`) (`VERIFIED`)  
**SQL Down-Migrations:** `12` (**missing `0000_down.sql` & `0005_down.sql`** — `LG-009`, P2)  
**Migrations Applied in Live PGlite Runtime:** **`12`** (live `GET /api/v1/health` returned `schemaMigrationsCount: 12`, confirming `0000_init_extensions.sql` & `0005_postgis_spatial.sql` are deferred/skipped on PGlite WASM — `LG-017`, P2)  
**`CREATE TABLE` Definitions:** `114` (`115` base tables including `schema_migrations`).

## 1. Key Schema & Seed Findings (`VERIFIED`)

- **Zero Schema Duplication:** Shared crew↔clinician coordination (`clinical-coordination.routes.ts`) and all new interactive components (`HospitalReferralFolder`, `PeakChart` trends) reuse existing tables (`care_missions`, `referral_requests`, `referral_packets`, `referral_packet_versions`, `referral_clarifications`, `referral_review_records`, `audit_events`).
- **Dual Permission Seed Drift (`LG-004`, P2 / `AUDIT-ERR-04`):** `seed-core.ts` seeds `referral:review` while `seed-auth-extras.ts` seeds `referral.review`. Defended cleanly at runtime without RBAC bypass.
- **Live Synthetic Seed Counts:** `24` orgs · `15` hospitals · `36` ambulances · `110` missions · `92` referrals (all visibly labeled `SYNTHETIC_DEMO_ENVIRONMENT`).
- **Native Seed Distribution Observation:** Seeded missions cluster heavily in recent UTC buckets, producing legitimate flat-then-spike Monthly `PeakChart` series (truthful, not artificially smoothed).

## 2. Environment Parity Gap (`NOT TESTED`)

- Native **PostgreSQL 16 + PostGIS 3.4**, spatial indexes, multi-process row locking, and `scripts/backup-postgres.sh` / `scripts/restore-verify.sh` remain **`NOT TESTED`** locally (`docker`, `psql`, `postgres`, `pg_dump`, `pg_restore` missing on host).
