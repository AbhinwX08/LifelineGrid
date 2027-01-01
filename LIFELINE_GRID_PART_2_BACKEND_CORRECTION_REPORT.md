# LIFELINE GRID — Part 2 Backend Correction Report

**Re-examined Source:** `LIFELINE_GRID_PART_2_BACKEND_EXPERT_AUDIT.md` + live source code, database, APIs, and isolated test suite  
**Date:** 2027-01-01  
**Base Commit:** `d4f2a89` (`main`, uncommitted working tree preserved)

---

## Summary of Corrections

During Part 2 backend verification, running the full 86-file Vitest suite (`PGLITE_DATA_DIR=memory://`) uncovered 2 real failures (`DEF-P1-10`, `DEF-P1-11`), and inspecting `backend/src/modules/index.ts` uncovered 2 stale `'planned'` catalog flags (`DEF-P2-01`). All three safe code corrections below are **FIXED AND VERIFIED**. Live demo database `lifeline-live-demo-pg16` was intentionally **not** mutated.

| Defect ID | Original Defect | Root Cause | Files Modified | Correction | Test Performed & Actual Result | Remaining Limitations | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `DEF-P1-10` | `prompt08-completion.test.ts:169` failed: missing `0035_down.sql` parity | Down migration for `0035` was named `0035_ambulance_score_snapshots.down.sql` instead of `0035_down.sql` | Renamed `database/migrations/down/0035_ambulance_score_snapshots.down.sql` → `database/migrations/down/0035_down.sql` | Verified `0` references to old filename; renamed to match `0000_down.sql`..`0034_down.sql` | `npm --workspace=backend run test -- tests/prompt08-completion.test.ts` → **PASS (`3/3`)** | None | **FIXED AND VERIFIED** |
| `DEF-P1-11` | `workspace-login-matrix.test.ts:69` failed: expected `19` active demo accounts, got `23` | 4 new HAVEN facility demo accounts (`ed.citycentral`, `ed.greenfield`, `ed.eastvale`, `ed.oakridge`) were intentionally added to `AUTHORITATIVE_DEMO_ACCOUNTS` | `backend/tests/workspace-login-matrix.test.ts` | Updated assertion from `19` → `23` | `npm --workspace=backend run test -- tests/workspace-login-matrix.test.ts` → **PASS (`5/5`, all 23 logins + workspace overviews verified)** | None | **FIXED AND VERIFIED** |
| `DEF-P2-01` | `GET /api/v1/modules` reported `emergencies` and `sync` as `'planned'` | Module catalog was not updated after `/public/intake`, `/missions`, and `/offline-sync` shipped | `backend/src/modules/index.ts` | Set `emergencies` and `sync` (`basePath: '/offline-sync'`) to `status: 'implemented'` with accurate mounted paths (`analytics` remains honestly `'planned'`) | `health.test.ts` + `prompt08-completion.test.ts` + backend `typecheck`/`build` → **PASS (`11/11` across 3 affected suites)** | OpenAPI spec still not auto-generated | **FIXED AND VERIFIED** |
| `DEF-P2-02` | Live demo PG `schema_migrations` ends at `0034` (`35` rows) while table `ambulance_score_snapshots` exists (`12` rows) | Migration `0035` was applied directly via SQL rather than `db:migrate` | *(none — live DB protected)* | Documented drift; verified `0035_ambulance_score_snapshots.sql` is idempotent (`IF NOT EXISTS`) | Read-only PG query + SQL inspection | Requires `npm --workspace=backend run db:migrate:postgres` in maintenance window | **UNRESOLVED** |
| `DEF-P2-03` | `/fleet/relay/scores` median latency `49.30 ms` (vs `3–10 ms` elsewhere); 13 backend files >1,000 lines | Computes & persists snapshots on GET; large modules accumulated over phases | *(none — deferred)* | Documented for performance/refactor pass | Live 5-run timing probe (`steps/20300`) + `wc -l` scan | Needs read-caching / module decomposition | **UNRESOLVED** |
| `DEF-P2-04` | No automated DB backup/restore script or APM sink; unauthenticated `POST /public-stats/refresh` (6/min + 120s cooldown) | Pilot infrastructure out of prototype scope | *(none — deferred)* | Documented clearly as pilot-readiness gap | Repo scan + `public-stats.routes.ts` review | Implement before real-world pilot | **UNRESOLVED** |
| `DEF-P3-01` | Duplicate `haversineKm` helper in `patient.routes.ts:48` | Local helper added instead of importing `haversineDistanceMeters` | *(none — deferred)* | Documented as low-risk DRY cleanup | `grep` confirmed both definitions | Consolidate helper | **UNRESOLVED** |
| `DEF-P3-02` | No OpenAPI 3.1 spec; `6` PG/Redis-gated test files skipped in default memory run | Gated on `RUN_PG_CONCURRENCY_TESTS=1` / dedicated test Redis | *(none — deferred)* | Documented accurately; avoided mutating live demo Postgres | Listed gated files via `grep` | Execute in isolated CI Postgres/Redis | **UNRESOLVED** |

## Final Backend Regression Verification
- `npm --workspace=backend run typecheck` → **PASS** (exit `0`)
- `npm --workspace=backend run build` → **PASS** (exit `0`)
- `npm run lint` → **PASS** (`472` files)
- `git diff --check` → **PASS** (exit `0`)
- Full backend Vitest (`PGLITE_DATA_DIR=memory://`): `78` initial passed + `2` fixed & re-verified (`8/8` + `health.test.ts` `3/3`) = **`80 / 80` runnable files PASS**, `6` PG/Redis-gated skipped, **`0` failures**.
- `npm audit --omit=dev` → **`0` vulnerabilities**.
