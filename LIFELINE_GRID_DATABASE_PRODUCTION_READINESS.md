# LIFELINE GRID — DATABASE PRODUCTION READINESS

**Phase:** Prompt 15  
**Date:** 2026-12-25  
**Target Engine:** PostgreSQL 16 + PostGIS 3.4  
**Local Dev Engine Verified:** Embedded PGlite WASM (`0.6.4`) — **no PostGIS**

---

## 1. Migration Inventory (`database/migrations/`)

| Migration | Description | PGlite | Native Postgres 16 + PostGIS 3.4 | Down Script |
|---|---|---|---|---|
| `0000_init_extensions.sql` | Enables `pgcrypto` & `postgis` | Skipped intentionally | **IMPLEMENTED, NOT VERIFIED** | N/A (extensions) |
| `0001_identity_patient_fleet.sql` | Orgs, tenants, users, roles, patients, fleet | **VERIFIED** | CI configured | `down/0001_down.sql` |
| `0002_trustnet_and_missions.sql` | TRUSTNET records, Care Missions, events | **VERIFIED** | CI configured | `down/0002_down.sql` |
| `0003_eligibility_routing_facilities.sql` | Eligibility, route legs, hospitals | **VERIFIED** | CI configured | `down/0003_down.sql` |
| `0004_clinicians_referrals_audit_sync.sql` | Clinicians, referrals, audit, outbox | **VERIFIED** | CI configured | `down/0004_down.sql` |
| `0005_postgis_spatial.sql` | `GEOGRAPHY(Point, 4326)`, `LINESTRING`, GiST indexes | Skipped intentionally | **IMPLEMENTED, NOT VERIFIED** | N/A (guarded by `pg_extension`) |
| `0006_auth_workspaces_and_invitations.sql` | Workspaces, sessions, invitations | **VERIFIED** | CI configured | `down/0006_down.sql` |
| `0007_care_mission_orchestrator.sql` | Mission orchestrator constraints | **VERIFIED** | CI configured | `down/0007_down.sql` |
| `0008_trustnet_passport_and_shifts.sql` | Evidence Passports, shift check-ins | **VERIFIED** | CI configured | `down/0008_down.sql` |
| `0009_recommendation_engine_and_coverage.sql` | Eligibility runs, Coverage Guard | **VERIFIED** | CI configured | `down/0009_down.sql` |
| `0010_referral_orchestration_extensions.sql` | Closed-loop referral extensions | **VERIFIED** | CI configured | `down/0010_down.sql` |
| `0011_mission_lifecycle_and_handover.sql` | Canonical lifecycle & handover | **VERIFIED** | CI configured | `down/0011_down.sql` |
| `0012_family_coordination_and_readiness.sql` | Family coordination & readiness | **VERIFIED** | CI configured | `down/0012_down.sql` |
| `0013_admin_governance_and_incidents.sql` | Admin governance & operational incidents | **VERIFIED** | CI configured | `down/0013_down.sql` |

**Active tables verified on PGlite:** `114` unique tables · `12/12` non-extension migrations have reversible `down/` scripts · SHA-256 migration checksum immutability enforced in [migrations.ts](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/backend/src/db/migrations.ts).

## 2. Production Hardening Guards

- **No PGlite in Production:** [env.ts](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/backend/src/config/env.ts) fails fast if `NODE_ENV=production` and effective engine is not `postgres`.
- **No Demo Seeds / Reset in Production:** `migrations.ts` (`resetDevelopmentSchema`), `seed.ts`, and `seed-tricity-dataset.ts` explicitly throw `SAFETY BLOCK` when `NODE_ENV=production`.
- **Readiness Probe Behavior:** `GET /api/v1/health/ready` returns `200` with `status: "ready"` only when PostgreSQL **and** PostGIS are available, `status: "degraded"` when PostGIS is absent, and `503` when a configured database is unreachable.
- **Connection Pooling:** `DATABASE_POOL_MAX` (default `10`, bounded `1–100`) and `DATABASE_CONNECT_TIMEOUT_MS` (default `5000ms`, `idleTimeoutMillis: 30000ms`).

## 3. Native PostgreSQL / PostGIS Verification Gap (Honest Status)

- **Local host lacks:** `docker`, `psql`, `postgres`, `pg_dump`, `pg_restore`.
- **Automated fix added:** New `postgis-migrations` job in [.github/workflows/ci.yml](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/.github/workflows/ci.yml) spins up `postgis/postgis:16-3.4`, runs `npm run db:migrate`, prints `npm run db:status`, and executes `npm run db:reset` to prove rollback + re-migration.
- **Before staging sign-off:** Run that CI job (or `docker compose up -d postgres`) and verify:
  1. `pgcrypto` and `postgis` extensions are installed (`SELECT extname, extversion FROM pg_extension`).
  2. `geom_point` / `geom_line` columns and GiST indexes exist on all 5 tables in `0005_postgis_spatial.sql`.
  3. `EXPLAIN ANALYZE` confirms GiST usage on nearest-ambulance / radius queries.
  4. Concurrent HTTP load tests (`k6` / Artillery) execute against real PostgreSQL (existing PGlite WASM baseline is **not** a production benchmark).

## 4. Recommended Production Database Baseline

- **PostgreSQL 16 + PostGIS 3.4** managed HA cluster (Multi-AZ primary + standby).
- Enforce `sslmode=require` (or `verify-full` with CA bundle).
- Separate roles: `lifeline_migrator` (DDL privileges during deploy window only) vs `lifeline_app` (least-privilege DML only).
- **PgBouncer** (transaction pooling) if horizontal scaling pushes total connections near DB limit.
- Automated PITR (WAL archiving, 7–35 day retention) + encrypted daily `pg_dump -Fc` snapshots via [backup-postgres.sh](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/scripts/backup-postgres.sh).
