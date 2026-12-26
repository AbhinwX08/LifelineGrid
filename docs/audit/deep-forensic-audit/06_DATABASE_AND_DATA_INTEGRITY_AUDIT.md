# 06 — Database and Data Integrity Audit

**Status:** `VERIFIED` via migration directory inspection; native PostgreSQL 16 + PostGIS runtime is `NOT TESTED` (no local `psql`/`postgres`/`docker`).

---

## 1. Migration Inventory (`database/migrations/`)

| # | Up Migration | Down Migration | Status |
|---|---|---|---|
| `0000` | `0000_init_extensions.sql` | **MISSING (`0000_down.sql`)** | **P2 GAP** |
| `0001` | `0001_identity_patient_fleet.sql` | `down/0001_down.sql` | `VERIFIED` |
| `0002` | `0002_trustnet_and_missions.sql` | `down/0002_down.sql` | `VERIFIED` |
| `0003` | `0003_eligibility_routing_facilities.sql` | `down/0003_down.sql` | `VERIFIED` |
| `0004` | `0004_clinicians_referrals_audit_sync.sql` | `down/0004_down.sql` | `VERIFIED` |
| `0005` | `0005_postgis_spatial.sql` | **MISSING (`0005_down.sql`)** | **P2 GAP** |
| `0006` | `0006_auth_workspaces_and_invitations.sql` | `down/0006_down.sql` | `VERIFIED` |
| `0007` | `0007_care_mission_orchestrator.sql` | `down/0007_down.sql` | `VERIFIED` |
| `0008` | `0008_trustnet_passport_and_shifts.sql` | `down/0008_down.sql` | `VERIFIED` |
| `0009` | `0009_recommendation_engine_and_coverage.sql` | `down/0009_down.sql` | `VERIFIED` |
| `0010` | `0010_referral_orchestration_extensions.sql` | `down/0010_down.sql` | `VERIFIED` |
| `0011` | `0011_mission_lifecycle_and_handover.sql` | `down/0011_down.sql` | `VERIFIED` |
| `0012` | `0012_family_coordination_and_readiness.sql` | `down/0012_down.sql` | `VERIFIED` |
| `0013` | `0013_admin_governance_and_incidents.sql` | `down/0013_down.sql` | `VERIFIED` |

- **Totals:** `14` up-migrations, `12` down-migrations, **`114` `CREATE TABLE` definitions** (`115` base tables including `schema_migrations`).
- **Missing Rollbacks:** `0000_down.sql` and `0005_down.sql` are absent. While extensions/PostGIS teardowns are intentionally sensitive, their absence prevents automated full-cycle rollback verification and should be explicitly added or documented as guarded no-ops.

---

## 2. Schema Reuse & Seed Integrity (`VERIFIED`)

- **Shared Clinical Coordination (`coordination`):** Added zero duplicate tables; reuses existing `referral_requests`, `referral_packets`, `referral_packet_versions`, `referral_clarifications`, `referral_review_records`, `mission_events`, `mission_outbox_events`, `notification_records`, and `audit_events`.
- **Live Synthetic Seed Counts (`GET /api/v1/public/stats`):** `24` organizations, `15` hospitals, `36` ambulances, `110` missions, `92` referrals.
- **Seed Permission Inconsistency (`AUDIT-ERR-04`, `VERIFIED`):**
  - `backend/src/db/seed-core.ts:79,122` seeds `'referral:review'` (colon convention).
  - `backend/src/db/seed-auth-extras.ts:49,97` seeds `'referral.review'` (dot convention).
  - Runtime endpoints defend against this by accepting either, but the underlying seed catalogue remains duplicated.

---

## 3. Environment Parity Limitation (`NOT TESTED`)

- Local development, automated tests, and the live audit backend run on **PGlite WASM** (`DATABASE_ENGINE=pglite`).
- Native **PostgreSQL 16 + PostGIS 3.4** runtime, spatial index performance, concurrent row-locking behavior across multiple pooled clients, and `scripts/backup-postgres.sh` / `scripts/restore-verify.sh` remain **`NOT TESTED`** in this environment because `docker`, `psql`, `postgres`, `pg_dump`, and `pg_restore` are not installed.
