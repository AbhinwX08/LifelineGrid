# Prompt 06A — Controlled P0 Corrections & Security Hardening Report

> Completed as a strictly scoped maintenance phase. No Prompt 06 features, frontend redesigns, or unrelated refactors were introduced.

## Summary of All Four P0 Fixes

| ID | Original Finding | Root Cause | Resolution | Files Modified / Created |
| :--- | :--- | :--- | :--- | :--- |
| **P0-1 (`SEC-01`)** | `GET /api/v1/trustnet/shifts/:shiftId` checked `tenant_id` only (IDOR). | Inline SQL omitted role, crew assignment, org supervisor, and dispatcher jurisdiction checks. | Added `getShiftDetail()` enforcing `AMBULANCE_CREW` (assigned crew OR same-org `PROVIDER_ADMIN`/`FLEET_MANAGER`), `DISPATCHER` (authorized `jurisdiction_codes`), `ADMIN` (tenant). Also hardened `GET /resources/:resourceId/*` with `requireRoles` (denying `PATIENT`) and scoped `GET /shifts/my-active` by `tenant_id`. | `trustnet.service.ts`, `trustnet.routes.ts` |
| **P0-2** | `trustnet_passports` uses `SUSPENDED`; `resource_evidence` / `resource_state_history` / `ambulances.readiness_state` use `SUSPENDED_OUT_OF_SERVICE`. | Two distinct state layers lacked a single canonical mapper. | Preserved both intentional layers without destructive DDL; added `trustnet.states.ts` with `toOperationalReadinessState`, `toTrustnetTruthState`, `isSuspendedState`, and `blocksEligibilityByTruthState`. Exposed `operational_readiness_equivalent` on passport and shift responses. | `trustnet.states.ts` (new), `trustnet.service.ts` |
| **P0-3** | `AMB-H2`, `AMB-H3`, `AMB-M4`, `AMB-M5` lacked crews, shifts, and equipment records. | Initial seed only populated scenario-active subset. | Added idempotent `seedMissingFleetRecords()` creating fictional crew users, memberships, `ambulance_crews`, `crew_shift_records`, `ambulance_equipment`, `ambulance_equipment_checks`, and matching `resource_evidence` + `verification_records` + `evidence_expiry_records` + `resource_state_history`. | `seed-fleet-extras.ts` (new), `seed.ts` |
| **P0-4** | `oneTapShiftCheckIn` omitted inserting a `resource_state_history` row. | History writes were only implemented inside `decideTrustnetEvidence` and `sweepExpiredPassports`. | Added transactional `resource_state_history` inserts inside `oneTapShiftCheckIn` (after idempotency early-return), `reportShiftIssue`, and `suspendOrReinstateResource` using canonical state mapping. Rejected or duplicate calls write zero history rows. | `trustnet.service.ts` |

## Database & Migration Details

- **No destructive DDL or new migration required** — existing schema (`0001`–`0004`, `0006`–`0008`, 109 domain tables) remains intact.
- `npm run db:reset` re-applied all 7 core migrations cleanly (`0000` & `0005` skipped on embedded PGlite because PostGIS is absent) and ran all seed modules idempotently.

## Exact Verification Results

| Command / Suite | Result | Details |
| :--- | :--- | :--- |
| `npm run db:reset` | **PASS** | 7 migrations applied, all seeds including `seedMissingFleetRecords` succeeded |
| `npm run typecheck` | **PASS** | `backend` (`tsc --noEmit`) & `frontend` (`tsc -b --noEmit`) exited `0` |
| `npm test` | **PASS** | **40 passed, 0 failed, 0 skipped** across **7 test files** (`7.45s`) |
| — `tests/health.test.ts` | **3/3 passed** | Liveness, honest PGlite readiness, module catalog |
| — `tests/security.test.ts` | **6/6 passed** | 404, fail-closed `401`, validation `400`, RBAC `403`, `scrypt` |
| — `tests/auth.test.ts` | **6/6 passed** | Cookies, CSRF, throttling `429`, refresh replay revoke, workspace selector, cross-org isolation |
| — `tests/database.test.ts` | **10/10 passed** | 90+ tables, seed idempotency, Scenarios 1–5, triggers, constraints, reset/re-seed |
| — `tests/missions.test.ts` | **5/5 passed** | `112`/`108`, public intake, dupes, state machine, concurrency, 15-step timeline |
| — `tests/trustnet.test.ts` | **6/6 passed** | 5 truth states, verify/reject, 1-tap YES/NO, expiry sweep, Hospital Trust History |
| — `tests/prompt-06a.test.ts` | **4/4 passed** | P0-1 IDOR matrix (4 allowed / 5 denied), P0-2 dual-layer state mapping, P0-3 all 4 fleet units + evidence idempotency, P0-4 exact-once `resource_state_history` on check-in |
| `npm run build` | **PASS** | Backend compiled (`tsc -p tsconfig.build.json`) & Frontend built (`vite build`, 339.86 kB JS / 23.43 kB CSS) |

## Remaining Limitations (Unchanged, Out of Prompt 06A Scope)

- External PostgreSQL 16 + PostGIS 3.4 (`0005_postgis_spatial.sql`) not run locally (Docker/`psql` absent).
- P1–P3 items remain untouched as planned (sidebar sub-views, frontend intake/Trust History UI, `vitest` dev-only audit notice, blueprint PDFs absent).
- Ready to proceed to **Prompt 06** upon your approval.
