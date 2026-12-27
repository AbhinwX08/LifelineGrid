# Phase 3B-1 — Central Care Mission Transition Engine Report

**Project:** Lifeline Grid  
**Repository:** `/Users/abhinavupadhyay/Documents/LIFELINE_GRID`  
**Branch:** `main`  
**Base Checkpoint:** `2d38cfd43e6a62b72e7c6109a3e0db815a97d868`  
**Status:** Uncommitted local changes only (no commit, no push, Phase 3B-2 not started).

---

## A. Executive Summary
Implemented a centralized, transactional Care Mission transition helper (`assertAndApplyMissionTransition`) and terminal-state guard (`assertMissionNotTerminal` / `lockMissionForUpdate`) in [mission-transition.helper.ts](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/backend/src/modules/missions/mission-transition.helper.ts), eliminating direct unvalidated `UPDATE care_missions` mutations across `mission.service.ts` and all 7 mission lifecycle functions in `mission-lifecycle.service.ts`.

---

## B. Original Defects Addressed
- **`BUG-SM-01` (HIGH):** `acknowledgeMissionAssignment()`, `recordHospitalArrival()`, `initiateHandover()`, `completeHandover()`, and `requestDestinationChange()` previously updated `care_missions.current_state` without calling `validateMissionTransition()` or checking `TERMINAL_STATES`.
- **`BUG-SM-04` (MEDIUM):** `escalateMission()` and `updateMissionEta()` previously allowed mutations on terminal (`CLOSED`, `CANCELLED`, `MISSION_COMPLETED`, `MISSION_CANCELLED`) missions.
- **Duplicated transition SQL:** Replaced ~115 lines in `mission.service.ts` and ~90 lines in `mission-lifecycle.service.ts` with a single authoritative helper.
- **Missing legitimate transitions in matrix:** Added `PATIENT_CONTACT_CONFIRMED → DESTINATION_CHANGE_PENDING` and `DESTINATION_CHANGE_PENDING → ARRIVED_AT_HOSPITAL | ARRIVED_AT_FACILITY` to `MISSION_TRANSITIONS` so guarded destination changes preserve compatibility with existing verified workflow tests (`lifecycle.test.ts`).

---

## C. New Helper Design
Created [mission-transition.helper.ts](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/backend/src/modules/missions/mission-transition.helper.ts) exporting:
1. `isKnownMissionState(state)`: Guards against unknown/unrecognized state strings using `MISSION_STATES`.
2. `assertMissionNotTerminal(currentState)`: Throws `400 INVALID_TRANSITION` for unknown states and `409 TERMINAL_STATE` for any state in the authoritative `TERMINAL_STATES` set.
3. `lockMissionForUpdate(tx, missionId, tenantId)`: Executes `SELECT ... FROM care_missions WHERE id = $1 FOR UPDATE` inside caller's transaction and rejects missing or cross-tenant records with `404`.
4. `assertAndApplyMissionTransition(tx, params)`:
   - Reuses caller's `tx` and optional `lockedMission` row (no redundant lock).
   - Verifies tenant match, known source & target states, non-terminal source state, optional `expectedVersion` (`409 CONCURRENT_MODIFICATION`), and authoritative `validateMissionTransition()`.
   - Updates `care_missions.current_state` and increments `current_version_number` **exactly once**.
   - Writes `mission_closures` (on terminal completion), `mission_status_history`, `mission_events`, `mission_outbox_events`, and `audit_events` atomically in the **same transaction**.
   - Returns `outboxEvent` so callers invoke `missionOutboxBus.publish(outboxEvent)` **strictly after transaction commit**.

---

## D. Exact Lifecycle Functions Updated

| Function | File | Classification | Change Applied |
|---|---|---|---|
| `transitionMissionState()` | `mission.service.ts` | Real state transition | Delegates directly to `assertAndApplyMissionTransition()` (removed duplicate SQL). |
| `acknowledgeMissionAssignment()` | `mission-lifecycle.service.ts` | Real state transition | Locks mission via `lockMissionForUpdate()`, applies `CREW_ACKNOWLEDGED` via `assertAndApplyMissionTransition()`. |
| `escalateMission()` | `mission-lifecycle.service.ts` | Terminal guard only (overlay) | Uses `lockMissionForUpdate()` + `assertMissionNotTerminal()`; preserves non-destructive `has_active_escalation` overlay and does **not** increment version. |
| `updateMissionEta()` | `mission-lifecycle.service.ts` | Terminal guard only (metadata) | Uses `lockMissionForUpdate()` + `assertMissionNotTerminal()`; does **not** change `current_state` or increment version. |
| `requestDestinationChange()` | `mission-lifecycle.service.ts` | Real transition (accepted path) / terminal guard (pending path) | Checks `assertMissionNotTerminal()` upfront; accepted-referral path applies `DESTINATION_CHANGE_PENDING` via `assertAndApplyMissionTransition()`. |
| `recordHospitalArrival()` | `mission-lifecycle.service.ts` | Real state transition | Locks via `lockMissionForUpdate()`, applies `ARRIVED_AT_HOSPITAL` via `assertAndApplyMissionTransition()`. |
| `initiateHandover()` | `mission-lifecycle.service.ts` | Real state transition | Locks via `lockMissionForUpdate()`, guards non-terminal & arrival requirement, applies `HANDOVER_IN_PROGRESS` via `assertAndApplyMissionTransition()`. |
| `completeHandover()` | `mission-lifecycle.service.ts` | Real state transition | Locks `care_missions` before `referral_handover_records`, keeps explicit hospital-ack check, applies `HANDOVER_COMPLETED` via `assertAndApplyMissionTransition()`. |

---

## E. Terminal-State Protection
- Reuses the single authoritative `TERMINAL_STATES` set (`CLOSED`, `CANCELLED`, `MISSION_COMPLETED`, `MISSION_CANCELLED`).
- All 7 lifecycle endpoints and `transitionMissionState()` reject mutations on terminal missions with **`409 TERMINAL_STATE`**.
- Verified explicitly in `phase3b1-transition-engine.test.ts` (including attempting crew acknowledge against a cancelled mission with an active `OFFERED` assignment row).

---

## F. Version and Concurrency Handling
- Every state-changing operation locks `care_missions` with `SELECT ... FOR UPDATE`.
- `expectedVersion` mismatches return `409 CONCURRENT_MODIFICATION`.
- `current_version_number` increments **exactly once** per real state transition.
- Non-state metadata updates (`escalateMission`, `updateMissionEta`) do **not** increment `current_version_number`.
- Concurrent `Promise.all` transitions with identical `expectedVersion` result in `[200, 409]`.

---

## G. Event / History / Outbox Consistency
- Every state transition writes `mission_status_history`, `mission_events`, `mission_outbox_events`, and `audit_events` inside the **same database transaction**.
- Callers publish to `missionOutboxBus` **only after `db.withTransaction(...)` returns**.
- Forced mid-transaction rollback test confirms zero partial rows across all 3 tables and zero `missionOutboxBus.publish` calls.
- Append-only trigger on `mission_events` preserved intact; no patient PII added to event payloads.

---

## H. Authorization and Tenant Isolation
- Strict tenant check inside `lockMissionForUpdate()` returns `404` on foreign-tenant IDs.
- Existing role checks (`AMBULANCE_CREW` assigned-crew check, `HOSPITAL` receiving-hospital org check, `DISPATCHER` jurisdiction check) preserved unchanged.
- `validateMissionTransition()` enforces `allowedRoles` server-side across every transition.

---

## I. Tests Added or Modified
- Added [phase3b1-transition-engine.test.ts](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/backend/tests/phase3b1-transition-engine.test.ts) (`4` test cases covering all 12 Phase 3B-1 verification requirements):
  1. `assertMissionNotTerminal` guard on all 4 terminal states + unknown state rejection.
  2. Valid legacy→canonical transition (`RECEIVED`→`AWAITING_ALLOCATION`), unknown state `400`, invalid jump `400`, unauthorized role `403`, stale version `409 CONCURRENT_MODIFICATION`, and zero version bump on `escalations`/`eta`.
  3. All lifecycle mutations blocked with `409 TERMINAL_STATE` after cancellation (including crew `acknowledge` on an active assignment attached to a cancelled mission).
  4. Concurrent `Promise.all` transition conflict (`[200, 409]`) + forced mid-transaction rollback confirming zero partial rows and zero SSE publishes.
- No existing tests were modified or weakened.

---

## J. Commands Executed and Actual Results

| Command | Result |
|---|---|
| `npm run typecheck` (backend + frontend) | **PASS** (after fixing `AuthenticatedPrincipal` test fixture fields) |
| `npm run build` (backend + frontend Vite, 2212 modules) | **PASS** |
| `PREFIX="lg-p3b1-v2-$$" RATE_LIMIT_KEY_PREFIX="$PREFIX" RATE_LIMIT_MAX_REQUESTS=10000 npm test` | **PASS** — **`33/33` test files, `147/147` tests** (`33.00s`) |

*(Note: On the first run, 2 failures occurred: a test-fixture column typo `assigned_by_user_id` → `decided_by_user_id` in the new test, and `missions.test.ts` hitting `public-intake`'s 15/min rate limit across parallel suites. Switching the new test's helper to authenticated `POST /api/v1/missions` and running with a fresh Redis prefix passed all `33/33` files / `147/147` tests cleanly.)*

---

## K. Files Changed
- **Created:**
  - `backend/src/modules/missions/mission-transition.helper.ts`
  - `backend/tests/phase3b1-transition-engine.test.ts`
  - `phase3B1_central_transition_engine_report.md`
- **Modified:**
  - `backend/src/modules/missions/mission.state-machine.ts` *(+2 legitimate destination-change transitions)*
  - `backend/src/modules/missions/mission.service.ts` *(delegated `transitionMissionState` to helper)*
  - `backend/src/modules/missions/mission-lifecycle.service.ts` *(wired all 7 lifecycle functions to helper/terminal guard)*

---

## L. Database Changes
**None.** Zero schema migrations created or executed; `infrastructure/pglite-data/`, `backups/pglite-data-backup-20261226/`, and `infrastructure/pglite-data-corrupted-20261226T173656/` remain intact and untouched.

---

## M. Remaining Limitations (Out of Scope — Scheduled for Phase 3B-2+)
- `referral.service.ts` (`:630`, `:1116`) and `ambulance-recommendation.service.ts` (`:986`) still perform direct updates without bumping `current_version_number` / canonical-state handling (**Phase 3B-2**).
- `updateMissionEta()`, `recordHospitalArrival()`, and `initiateHandover()` idempotency pre-checks & `mission_outbox_events` write in `appendMissionEvent()` (**Phase 3B-3**).
- Frontend canonical status helper, Hospital/Patient SSE subscriptions, and freshness warnings (**Phase 3B-5 / 3B-6**).
- Expected `ERR_ERL_UNEXPECTED_X_FORWARDED_FOR` stderr notice in `rate-limit-redis.test.ts` (testing `TRUST_PROXY=0`).

---

## N. Phase 3B-1 Requirement Traceability

| Requirement | Status |
|---|---|
| Central `assertAndApplyMissionTransition` helper | Implemented & verified |
| Terminal-state protection (`409 TERMINAL_STATE`) | Implemented & verified |
| Reuse `MISSION_TRANSITIONS`, `validateMissionTransition()`, `toCanonicalStage()` | Implemented & verified |
| Wire into all 7 listed lifecycle functions | Implemented & verified |
| `FOR UPDATE` locking, `expectedVersion` conflict, exactly-once version bump | Implemented & verified |
| Atomic history/event/outbox/audit writes + post-commit publish | Implemented & verified |
| Auth, tenant isolation & rollback safety | Implemented & verified |
| Comprehensive Phase 3B-1 regression tests | Implemented & verified (`4/4` new, `147/147` total) |

---

## O. Final Status

**SUCCESS** — Phase 3B-1 implemented, verified (`33/33` backend files, `147/147` tests, typecheck & build passing), zero DB changes, zero commits/pushes. Stopped and awaiting explicit approval before starting **Phase 3B-2**.
