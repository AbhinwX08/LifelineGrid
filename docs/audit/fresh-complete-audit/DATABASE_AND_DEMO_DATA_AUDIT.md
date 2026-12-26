# DATABASE AND DEMO DATA AUDIT

**Date:** 2026-12-26  
**Target Engine (Local Demo):** Embedded PostgreSQL (`@electric-sql/pglite@0.6.4`)  
**Target Engine (Production):** PostgreSQL 16 + PostGIS 3.4 (`DATABASE_ENGINE=postgres`, unavailable locally — `FA-016`)  
**Safety Confirmation:** `infrastructure/pglite-data/` was **never modified, deleted, reset, or re-seeded**. All disposable checks ran on `/tmp/lg-audit-mig` (deleted after test) or `memory://`.

---

## 1. Migration Inventory & Parity

- **Up-migrations (`database/migrations/*.sql`):** **`15`** (`0000`–`0014`, including `0014_normalize_referral_review_permission.sql`).
- **Down-migrations (`database/migrations/down/*.sql`):** **`15`** (`0000_down.sql`–`0014_down.sql`) — `LG-009` parity resolved locally.
- **Applied on PGlite:** **`13`** applied; **`2`** transparently skipped (`0000_init_extensions.sql` and `0005_postgis_spatial.sql` require native PostgreSQL/PostGIS).
- **Public base tables in live seeded DB:** **`115`** (`SELECT COUNT(*) FROM pg_tables WHERE schemaname = 'public'`).
- **Disposable migrate + seed cycle:** Verified cleanly on `/tmp/lg-audit-mig` (`DEMO_DATASET_PROFILE=tricity DEMO_CLOCK_MODE=now`), exit code `0`, idempotent seed confirmed.

---

## 2. CRITICAL Environment Finding: Default `infrastructure/pglite-data/` Fails Init (`FA-001`, **P1**)

- **Command Executed:** `npm run db:status` (and `PGLITE_DATA_DIR=../infrastructure/pglite-data npm --workspace=backend run db:status`)
- **Observed Result:** **`PGlite failed to initialize properly`** (exit code `1`).
- **Impact:** `.env.example` sets `PGLITE_DATA_DIR=../infrastructure/pglite-data` as the default. Anyone running `npm run db:status` or starting the backend without overriding `PGLITE_DATA_DIR` to a fresh path crashes on startup.
- **Directory Timestamp:** `infrastructure/pglite-data/PG_VERSION` (`Dec 25 21:23`), `global/` (`Dec 26 11:15`).
- **Recommended Fix:** Back up/inspect `infrastructure/pglite-data/` (with user confirmation outside read-only audit), recreate it cleanly with the current `@electric-sql/pglite@0.6.4` binary + `DEMO_CLOCK_MODE=now`, and document safe recovery inside README / `check-env.mjs`.

---

## 3. Live Seeded Database Row Counts (`/tmp/lg-live-matrix`, `tricity` profile, `DEMO_CLOCK_MODE=now`)

| Table | Row Count | Notes |
|---|---:|---|
| `tenants` | `1` | `demo-metro` |
| `organizations` | `24` | Hospitals, ambulance operators, dispatch, admin |
| `hospitals` | `15` | Tricity regional network |
| `hospital_departments` | `15` | 1 core ED/department per seeded hospital |
| `ambulances` | `36` | Synthetic fleet |
| `crew_members` | `9` | Active crew profiles |
| `users` | `21` | `19` active + `1` `PENDING_APPROVAL` + `1` `SUSPENDED` |
| `care_missions` | `110` | Across canonical & legacy states (`ASSIGNED`: 1, `TRANSPORTING`: 1) |
| `mission_events` | `233` | Append-only timeline |
| `referral_requests` | `92` | `ACCEPTED`: 12, `DECLINED`: 13, `PENDING`: 11, `NEEDS_CLARIFICATION`: 11, `CAPACITY_UNCONFIRMED`: 11, `EXPIRED`: 11, `SUPERSEDED`: 11, `CANCELLED`: 11, `HANDOVER_ACKNOWLEDGED`: **`1`** |
| `referral_decisions` | `2` | Decision logs |
| `family_referral_requests` | `10` | Family second-referral demos |
| `trustnet_passports` | `51` | `VERIFIED_CURRENT`: 20, `REPORTED`: 10, `STALE`: 8, `SUSPENDED`: 7, `UNKNOWN`: 6 |
| `audit_events` | `189` | Append-only immutable trail |
| **Orphan Referrals Check** | **`0`** | `referral_requests LEFT JOIN care_missions` = `0` orphans |

*(Note: `department_capacity_snapshots`, `crew_shifts`, and `trustnet_evidence_records` did not exist under those literal names; capacity/shift/evidence live in the schema's renamed tables verified by `database.test.ts` and `trustnet.test.ts`.)*

---

## 4. Demo Data Quality & Seed Clock Issues

1. **`FA-005` (P2) — Default Seed Clock Staleness:** Running `runSeeds(db)` without explicitly setting `DEMO_CLOCK_MODE=now` falls back to fixed `SIM_CLOCK` (`2026-12-24T10:00:00.000Z`). On `2026-12-26`, evaluating ambulance recommendations against a freshly seeded `memory://` DB returned **`0` eligible / `9` excluded** (`STALE` / `EXPIRED`). Local `.env` (`backend/.env`) currently sets only `REDIS_URL`, omitting `DEMO_CLOCK_MODE=now` and `PGLITE_DATA_DIR`.
2. **`FA-006` (P2) — Sparse Hospital Trust History for Primary Demo Hospital:** Only `1` of `92` referrals is in `HANDOVER_ACKNOWLEDGED`. Primary Hospital login `ed.northgate@demo.lifeline.test` (`HOSP-NORTH-02`) returns **`INSUFFICIENT_HISTORY` (`0 / 0`)** on `GET /api/v1/trustnet/hospitals/:hospitalId/trust-history` — truthful, yet sparse for a showcase demo.
3. **Minor state vocabulary mix:** `care_missions.current_state` holds `2` non-canonical demo rows (`ASSIGNED`: 1, `TRANSPORTING`: 1) alongside canonical states (`RESOURCE_ASSIGNED`, `EN_ROUTE_TO_HOSPITAL`). UI handles both via state mapping, though normalizing future seeds would be cleaner.
