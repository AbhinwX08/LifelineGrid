# Database Health Audit

**Date:** 2026-12-25
**Engine Under Audit:** `@electric-sql/pglite` `^0.6.4` (embedded WASM PostgreSQL) + `pg` `^8.16.0` adapter ready for PostgreSQL 16 / PostGIS 3.4
**Local Data Directory:** `infrastructure/pglite-data/`

## 1. Migration Inventory & Reversibility

| Migration | `CREATE TABLE` Count | Active on PGlite | Reversible `down/` Script |
|---|---:|---|---|
| `0000_init_extensions.sql` | 0 | Skipped (PostGIS N/A on PGlite) | N/A |
| `0001_identity_patient_fleet.sql` | 27 | Yes | `0001_down.sql` |
| `0002_trustnet_and_missions.sql` | 15 | Yes | `0002_down.sql` |
| `0003_eligibility_routing_facilities.sql` | 29 | Yes | `0003_down.sql` |
| `0004_clinicians_referrals_audit_sync.sql` | 26 | Yes | `0004_down.sql` |
| `0005_postgis_spatial.sql` | 0 | Skipped (PostGIS N/A on PGlite) | N/A |
| `0006_auth_workspaces_and_invitations.sql` | 4 | Yes | `0006_down.sql` |
| `0007_care_mission_orchestrator.sql` | 5 | Yes | `0007_down.sql` |
| `0008_trustnet_passport_and_shifts.sql` | 3 | Yes | `0008_down.sql` |
| `0009_recommendation_engine_and_coverage.sql` | 2 | Yes | `0009_down.sql` |
| `0010_referral_orchestration_extensions.sql` | 0 | Yes | `0010_down.sql` |
| `0011_mission_lifecycle_and_handover.sql` | 0 | Yes | `0011_down.sql` |
| `0012_family_coordination_and_readiness.sql` | 1 | Yes | `0012_down.sql` |
| `0013_admin_governance_and_incidents.sql` | 2 | Yes | `0013_down.sql` |
| **Total** | **114 unique active tables** | **12 / 14 active** | **12 / 12 active have `down/`** |

## 2. Reset, Seed & Integrity Verification

All checks below passed (exit code `0`) in the latest Pre-Prompt 11 verification run:

- `npm run db:reset:tricity` — **PASS** (full reversible reset + core seed + Tricity extended seed).
- `npm run db:reset` — **PASS** (restores clean core dev DB in `infrastructure/pglite-data/`).
- `backend/tests/database.test.ts` & `backend/tests/dataset-integrity.test.ts` — **PASS**:
  - Zero orphaned foreign keys (`referral_requests.receiving_hospital_id` → `hospitals.id` checked explicitly).
  - Zero plaintext referral tokens (`token_hash !~ '^[a-f0-9]{64}$'` count = `0`).
  - Double-execution of `seedTricityDataset(tx)` produces identical row counts (strict idempotency verified).

## 3. Dual-Profile Seeding Safety

- **Core Profile (default — `npm run db:reset`):** Preserves exact Prompt 01–10 test fixture counts (10 organizations, 9 ambulances, 6 hospitals, 3 zones, 5 care missions).
- **Tricity Extended Profile (`npm run db:reset:tricity`):** Activated strictly via `DEMO_DATASET_PROFILE=tricity DEMO_CLOCK_MODE=now`. **Safety guard:** throws an error immediately if `NODE_ENV === 'production'` (`backend/src/db/seed-tricity-dataset.ts:22-24`).

## 4. Measured Query Latencies (Tricity Scale, PGlite WASM)

Measured via `performance.now()` inside `backend/tests/dataset-integrity.test.ts` across **24 orgs, 15 hospitals, 36 ambulances, 6 zones, 110 missions, 92 referrals, 210+ events**:

| Query / Service | Latency | Threshold |
|---|---:|---:|
| `getAdminOverview` | **2 ms** | < 2000 ms |
| `getOperationalAnalytics` | **6 ms** | < 2000 ms |
| `computeDistrictCoverage` | **8 ms** | < 2000 ms |
| `searchAuditEvents` (`limit: 50`) | **1 ms** | < 2000 ms |

## 5. Known Database Limitations

1. **No local PostgreSQL / PostGIS daemon:** `docker`, `psql`, and `postgres` are not installed on this machine, so migrations `0000` and `0005` (PostGIS spatial types/indexes) remain unexecuted locally.
2. **Embedded PGlite concurrency:** Single-process WASM storage is ideal for zero-Docker development and Vitest integration testing, **not** for multi-instance production deployment. Production must set `DATABASE_ENGINE=postgres` with PostgreSQL 16 + PostGIS 3.4.
3. **Migration `0010` & `0011` rollbacks:** Both alter existing tables cleanly; verify rollback behavior against a staging PostgreSQL snapshot before running down-migrations on real data.
