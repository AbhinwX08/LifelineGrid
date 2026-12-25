# LIFELINE GRID — Prompt 06 Implementation Report
## Eligibility-First Ambulance Recommendation Engine + District Coverage Guard

**Status:** COMPLETE & VERIFIED (STOPPED before Prompt 07)
**Date:** 2026-12-25
**Algorithm / Policy:** `eligibility-v1.0` / `ELIGIBILITY-GATES-V1`

---

## 1. Summary of Delivered Capabilities

1. **Database Migration (`0009_recommendation_engine_and_coverage.sql` + reversible `down/0009_down.sql`)**
   - Extended `ambulance_service_zones` with `cross_district_support_allowed` (default `TRUE`).
   - Extended `ambulance_recommendations` with `algorithm_version`, `policy_version`, `decision_status`, `expires_at`, `coverage_summary_json`, and `requirements_snapshot_json`.
   - Extended `recommendation_candidates` with `eta_source`, `is_simulated_eta`, `distance_basis`, `home_zone_id`, `home_zone_code`, `remaining_eligible_after`, `min_reserve_units`, `reserve_breached`, `exclusion_codes`, `capability_match_status`, and `explanation_json`.
   - Created `coverage_snapshots` (point-in-time reserve audit history) and `coverage_overrides` (explicit dispatcher reserve-breach overrides).
   - Preserved all existing Prompt 02 Domain F tables (`eligibility_rule_sets`, `eligibility_results`, `eligibility_rule_results`, `ambulance_assignments`, `assignment_decisions`, `assignment_override_records`, `coverage_impact_records`).

2. **Backend Allocation Intelligence (`backend/src/modules/allocation/`)**
   - `allocation.types.ts` — 18 canonical `EXCLUSION_CODES`, typed DTOs, `RANKING_WEIGHTS`, version constants, 10-minute recommendation TTL.
   - `mission-requirements.service.ts` — Non-diagnostic operational profiles (`PROFILE_A_STANDARD`, `PROFILE_B_ALS`, `PROFILE_C_TRAUMA_STRETCHER`) from `care_missions`, `emergency_requests`, `incident_categories`, and latest `emergency_assessments`.
   - `travel-estimation.service.ts` — Honest straight-line simulated ETA range estimator (`SIMULATED_HAVERSINE_FALLBACK`, detour factor `1.32`, ~`30 km/h`, `routeConfidence: 'LOW'`; returns `UNAVAILABLE` when GPS missing).
   - `eligibility-engine.service.ts` — Database-backed candidate discovery (PGlite & PostgreSQL compatible) + mandatory **8-gate evaluator** (`AUTHORIZED_OPERATOR`, `SERVICE_AREA_MATCH`, `VEHICLE_CATEGORY_MATCH`, `CREW_DUTY_READY`, `REQUIRED_EQUIPMENT`, `OPERATIONAL_STATE_AVAILABLE`, `EVIDENCE_FRESHNESS`, `SERVICE_CAPABILITY_MATCH`). Reuses canonical dual-layer state helpers from `trustnet.states.ts`. Collects all failed gates and exclusion codes without hiding secondary failures.
   - `coverage-guard.service.ts` — Live district coverage counts distinguishing `registeredCount`, `operationallyAvailableCount`, `committedCount`, `suspendedOrOosCount`, and **`verifiedEligibleCount`**. Strictly advisory reserve-breach detection (`NONE`, `ADVISORY`, `WARNING`, `CRITICAL_GAP`).
   - `recommendation-ranking.service.ts` — Deterministic weighted ranking strictly **after** mandatory eligibility filtering (`travelFeasibility: 0.40`, `capabilityMatch: 0.25`, `readinessFreshness: 0.20`, `coverageSafety: 0.15`) with tie-breakers (`compositeScore DESC`, `etaSeconds ASC`, `distanceMeters ASC`, `vehicle_code ASC`). Ineligible units always receive `rankPosition = null` and `compositeScore = null`.
   - `ambulance-recommendation.service.ts` — Persistence of snapshots/gates/coverage, `SUPERSEDED` rotation, `ESCALATED` + `NO_ELIGIBLE_AMBULANCE` exception on zero eligible units, transactional `FOR UPDATE` **live revalidation** on accept/override, expiry enforcement (`409 RECOMMENDATION_EXPIRED`), strict refusal to override `SUSPENDED` or failed mandatory gates, mandatory reason (`>=5` chars) for coverage overrides, idempotency protection, mission events, outbox events, and audit trail writes.
   - `allocation.routes.ts` — Wired into `backend/src/routes/v1.ts` (before `/missions` to avoid route shadowing) and marked `'implemented'` in `backend/src/modules/index.ts`.

3. **API Endpoints Added**
   - `GET /api/v1/missions/:missionId/recommendations`
   - `POST /api/v1/missions/:missionId/recommendations/evaluate`
   - `GET /api/v1/missions/:missionId/recommendations/:recommendationId`
   - `POST /api/v1/missions/:missionId/recommendations/:recommendationId/accept`
   - `POST /api/v1/missions/:missionId/recommendations/:recommendationId/override-coverage`
   - `POST /api/v1/missions/:missionId/recommendations/:recommendationId/reassess`
   - `GET /api/v1/coverage/districts`
   - `GET /api/v1/coverage/districts/:districtId`
   - `GET /api/v1/coverage/districts/:districtId/resources`

4. **Focused Dispatcher UI (`frontend/src/`)**
   - `services/allocation.service.ts` — Typed API client for missions, coverage districts, evaluation, accept, and override-coverage.
   - `components/allocation/RecommendationPanel.tsx` — Integrated exclusively into `WorkspaceShellPage.tsx` for `DISPATCHER` workspace. Shows live District Coverage summary (`REGISTERED` vs `ELIGIBLE` vs `MIN RESERVE`), mission selector, **Evaluate Recommendations** button, ranked eligible candidates with `TrustnetStatusBadge`, `SIMULATED ETA` labels, cross-district badge, expandable 8-gate details, **Accept** button, inline **Override Coverage** reason form on reserve breach, excluded candidates table with all exclusion codes/reasons, and honest `NO VERIFIED ELIGIBLE RESOURCE FOUND` escalation banner.

5. **Documentation**
   - `docs/ambulance-recommendation/architecture.md`
   - `docs/audits/PROMPT_06_IMPLEMENTATION_REPORT.md` (this file)

---

## 2. Files Created or Modified

**Created:**
- `database/migrations/0009_recommendation_engine_and_coverage.sql`
- `database/migrations/down/0009_down.sql`
- `backend/src/modules/allocation/allocation.types.ts`
- `backend/src/modules/allocation/mission-requirements.service.ts`
- `backend/src/modules/allocation/travel-estimation.service.ts`
- `backend/src/modules/allocation/eligibility-engine.service.ts`
- `backend/src/modules/allocation/coverage-guard.service.ts`
- `backend/src/modules/allocation/recommendation-ranking.service.ts`
- `backend/src/modules/allocation/ambulance-recommendation.service.ts`
- `backend/src/modules/allocation/allocation.routes.ts`
- `backend/tests/allocation.test.ts`
- `frontend/src/services/allocation.service.ts`
- `frontend/src/components/allocation/RecommendationPanel.tsx`
- `docs/ambulance-recommendation/architecture.md`
- `docs/audits/PROMPT_06_IMPLEMENTATION_REPORT.md`

**Modified:**
- `backend/src/routes/v1.ts` (mounted `missionRecommendationsRouter` & `coverageRouter`)
- `backend/src/modules/index.ts` (updated `allocation` status to `'implemented'`, `plannedPrompt: 'Prompt 06'`)
- `backend/vitest.config.ts` (added `testTimeout: 15000` to prevent cold-start WASM contention timeout on `health.test.ts`)
- `frontend/src/pages/WorkspaceShellPage.tsx` (rendered `RecommendationPanel` for `workspaceType === 'DISPATCHER'` only)

---

## 3. Verification Results (Actual Runs)

| Command | Result | Details |
|---|---|---|
| `npm run db:reset` | PASS | Reset + applied `0001`–`0004`, `0006`–`0009` + idempotent synthetic seed (`0000` & `0005` skipped on embedded PGlite as PostGIS is unavailable) |
| `npm run typecheck` | PASS | `backend` (`tsc --noEmit`) & `frontend` (`tsc -b --noEmit`) exited `0` |
| `npm test` | PASS | **8/8 test files, 45/45 tests passed** in `8.36s` (`security` 6, `health` 3, `missions` 5, `auth` 6, `trustnet` 6, `allocation` 5, `prompt-06a` 4, `database` 10; 0 failed, 0 skipped) |
| `npm run build` | PASS | Backend compiled (`tsc -p tsconfig.build.json`); Frontend built in `1.21s` (`dist/index.html` `0.97 kB`, `index-B6k1Hhd1.css` `24.81 kB`, `index-Cjc8EsBy.js` `355.20 kB` / gzip `104.47 kB`) |

---

## 4. Known Issues & Honest Limitations

- **Initial test timeout fix:** On the first full `npm test` run, `tests/health.test.ts` timed out at the default `5000ms` during parallel cold-start of 7 embedded PGlite WASM instances while all 44 other tests passed (`allocation.test.ts`: 5/5). Adding `testTimeout: 15000` in `backend/vitest.config.ts` resolved the contention cleanly; all 45/45 tests passed on re-run without modifying any assertions.
- **Simulated ETA only:** No live road-network router (OSRM/Valhalla) or live traffic feed is connected. All travel estimates are transparently tagged `SIMULATED_HAVERSINE_FALLBACK` (`isSimulatedEta: true`). Real road routing is scheduled for **Prompt 07**.
- **No PostGIS in local environment:** Local dev/tests use embedded PGlite WASM (`postgisEnabled: false`). Candidate discovery uses standard SQL behind a clean service boundary so PostGIS spatial indexing can be enabled in production PostgreSQL without changing callers.
- **No live browser screenshot test:** Chrome remote debugging (`DevToolsActivePort`) is unavailable in this environment; `RecommendationPanel` was verified via strict TypeScript checking and Vite production build only (no browser visual assertion claimed).
- **Seed clock freshness:** Demo seeds use fixed `SIM_CLOCK` (`2026-12-24T10:00:00.000Z`), so in real-time runs after that window, seeded ambulance passports correctly evaluate as `STALE` until refreshed by crew shift check-in or supervisor verification.
- **No external integrations:** All organisations, fleet, shifts, and missions are synthetic demonstration data.

---

## 5. Next Step Gate

Prompt 06 is complete and verified. **Stopped before Prompt 07** awaiting user approval.
