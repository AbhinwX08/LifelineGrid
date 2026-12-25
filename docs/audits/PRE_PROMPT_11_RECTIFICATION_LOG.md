# Pre-Prompt 11 — Rectification Log

**Date:** 2026-12-25
**Scope:** Real issues discovered and resolved across Prompts 06–10 and during Pre-Prompt 11 readiness verification.

## 1. Fixes Applied & Verified

| # | Area | Issue Discovered | Fix Applied | Verification |
|---|---|---|---|---|
| 1 | Dataset Scale & Multi-District Realism | Core seed (5 missions, 9 ambulances, 6 hospitals) was too small to realistically exercise coverage guard, analytics, and audit queries. | Added opt-in deterministic, idempotent `backend/src/db/seed-tricity-dataset.ts` + root script `db:reset:tricity` (blocked in `NODE_ENV=production`) without altering core test fixtures. | `npm run db:reset:tricity` exit `0`; `dataset-integrity.test.ts` verified 24 orgs, 15 hospitals, 36 ambulances, 6 zones, 110 missions, 92 referrals, 10 family requests, 210+ events. |
| 2 | Dataset Security & Performance Verification | Needed automated proof of idempotency, FK integrity, token hashing, and query latency on realistic volume. | Added `backend/tests/dataset-integrity.test.ts` checking double-seed idempotency, zero orphaned referral FKs, zero plaintext tokens, and `performance.now()` benchmarks. | **PASS** (`adminOverview: 2 ms`, `operationalAnalytics: 6 ms`, `districtCoverage: 8 ms`, `auditSearch: 1 ms`). |
| 3 | Prompt 08 Crew Transition Auth | `lifecycle.test.ts` returned `403` on crew state transition immediately after `/acknowledge`. | Updated `acknowledgeMissionAssignment` in `mission-lifecycle.service.ts` to insert the crew user into `mission_participants` idempotently. | `lifecycle.test.ts` passes inside 58/58 green run. |
| 4 | Prompt 06/07 Express 5 & TS Typing | `req.params['missionId']` triggered TS7053 with `mergeParams: true`; `AppError` constructor options mismatch in `ambulance-recommendation.service.ts`. | Added typed `param(req, key)` helper in `allocation.routes.ts` & `referral.routes.ts` and corrected `AppError` call signature. | `npm run typecheck` passes with 0 errors. |
| 5 | Parallel PGlite Vitest Timeouts | Cold-starting 8 embedded PGlite instances simultaneously caused `beforeAll` (`10s`) and `test` (`5s`) timeouts. | Configured `testTimeout: 15000`, `hookTimeout: 30000`, and `poolOptions.forks.maxForks: 4` in `backend/vitest.config.ts`. | `npm test`: **13/13 files, 58/58 tests passed in `17.10s`**. |
| 6 | Prompt 07 Seed Clock Drift | Fixed `SIM_CLOCK` caused seeded TRUSTNET passports to age into `STALE` during real-time runs. | Made seed clock configurable via `DEMO_CLOCK_MODE=now` / `SIMULATION_CLOCK_ISO` in `backend/src/db/seed-ids.ts` without weakening expiry rules. | Verified across `trustnet.test.ts`, `referrals.test.ts`, and `db:reset:tricity`. |
| 7 | Public Route Headless Browser Check | Previous reports listed Chrome rendering as completely unverified. | Ran headless Google Chrome `159.0.8154.113` against built `frontend/dist` (`vite preview`) for `/`, `/intake`, `/login`. | HTTP `200`, exit `0`, full React DOM verified; preview process terminated cleanly. |

## 2. Checks Performed Requiring No Code Change

- **Mock/TODO/FIXME Sweep:** `grep -rnE "TODO|FIXME|MOCK|DUMMY|FAKE" frontend/src/ backend/src/` → **0 matches**.
- **Dependency Security Audit:** `npm audit --omit=dev` → **`found 0 vulnerabilities`**.
- **Production Build:** `npm run build` → **PASS** (`1.15s` Vite build; backend TS compile clean).

## 3. Items Explicitly Deferred (Not Silently Changed)

1. **Stale header copy** (`frontend/src/components/layout/AppHeader.tsx:21`: `Phase 03 Auth & RBAC`) — logged as P2 polish; left untouched to preserve verified build state until next UI pass.
2. **External SMS/email/push providers** — blocked pending real provider credentials.
3. **Live road-network routing/traffic/GPS** — blocked pending API credentials (`SIMULATED ETA` label preserved).
4. **Local PostgreSQL 16 + PostGIS 3.4** — blocked locally because `docker`/`postgres` are not installed.
5. **Authenticated Playwright E2E & visual screenshots** — blocked pending Playwright installation.
6. **3D Map / MapLibre GL / Ambulance GLTF models** — scheduled for upcoming frontend/3D phase.
