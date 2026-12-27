# Phase 3A — Care Mission State Machine Audit & Transition Design

**Project:** Lifeline Grid  
**Repository:** `/Users/abhinavupadhyay/Documents/LIFELINE_GRID`  
**Branch:** `main`  
**Verified Checkpoint:** `2d38cfd43e6a62b72e7c6109a3e0db815a97d868` (`chore: checkpoint phase 1 and 1B stabilization`)  
**Audit Type:** Strictly **read-only** audit and design blueprint (zero source code modified, zero DB changes, zero commits).

---

## A. Executive Summary

Lifeline Grid already has a solid **Single Care Mission** backbone (`care_missions`, append-only `mission_events`, `mission_status_history`, transactional `mission_outbox_events`, `audit_events`, and a `48`-state transition matrix in [mission.state-machine.ts](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/backend/src/modules/missions/mission.state-machine.ts)).

However, tracing every actual `UPDATE care_missions` site across the codebase uncovered **6 concrete lifecycle & concurrency defects**:

1. **`BUG-SM-01` (HIGH):** `validateMissionTransition()` is called in **only 1 of 13** `UPDATE care_missions` sites ([mission.service.ts:734](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/backend/src/modules/missions/mission.service.ts#L734)). Lifecycle shortcuts (`acknowledgeMissionAssignment`, `recordHospitalArrival`, `requestDestinationChange`, `completeHandover`) directly overwrite `current_state` without calling `validateMissionTransition()` or checking `TERMINAL_STATES`.
2. **`BUG-SM-02` (HIGH):** [referral.service.ts:630](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/backend/src/modules/referrals/referral.service.ts#L630) and [referral.service.ts:1116](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/backend/src/modules/referrals/referral.service.ts#L1116) overwrite `care_missions.current_state` **without incrementing `current_version_number`**, breaking optimistic concurrency checks (`expectedVersion`).
3. **`BUG-SM-03` (HIGH):** **48 states** (Prompt 02–07 legacy aliases + Prompt 08 canonical states + referral/destination subsystem states) coexist inside one `care_missions.current_state` column, and helper sets in `referral.service.ts:618` and `ambulance-recommendation.service.ts:986` **omit** canonical Prompt 08 states (`RESOURCE_ASSIGNED`, `EN_ROUTE_TO_PATIENT`, `ON_SCENE`, `PATIENT_CONTACT_CONFIRMED`, `AWAITING_ALLOCATION`, `RESOURCE_RECOMMENDED`). Sending a referral also overwrites active ambulance response states (`EN_ROUTE_TO_PICKUP` → `FACILITY_COORDINATION_PENDING`).
4. **`BUG-SM-04` (MEDIUM):** `escalateMission()` ([mission-lifecycle.service.ts:345](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/backend/src/modules/missions/mission-lifecycle.service.ts#L345)) and `updateMissionEta()` ([mission-lifecycle.service.ts:460](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/backend/src/modules/missions/mission-lifecycle.service.ts#L460)) do not block terminal (`CLOSED`/`CANCELLED`/`MISSION_COMPLETED`/`MISSION_CANCELLED`) missions.
5. **`BUG-SM-05` (MEDIUM):** `updateMissionEta()` accepts `idempotencyKey` without pre-checking `mission_events.idempotency_key`; `recordMissionEvent()` publishes to `missionOutboxBus` without inserting into `mission_outbox_events`.
6. **`BUG-SM-06` (MEDIUM):** `PatientDashboardPage` and `HospitalDashboardPage` rely on manual fetch / `30s` polling with **no live SSE subscription**, and workspaces display raw `current_state` strings (e.g. `EN_ROUTE_TO_PICKUP` vs `EN_ROUTE_TO_PATIENT`) instead of calling `toCanonicalStage()`.

**Good news:** Most Phase 3B fixes require **zero database migrations** and are small, surgical backend/frontend updates reusing the existing modular monolith.

---

## B. Existing Architecture and Source of Truth

| Concern | Authoritative Source of Truth | Key Files |
|---|---|---|
| Mission identity & top-level state | `care_missions.current_state` + `current_version_number` | `0002_trustnet_and_missions.sql`, `0007_care_mission_orchestrator.sql`, `0011_mission_lifecycle_and_handover.sql` |
| State-transition rules | `MISSION_TRANSITIONS` + `validateMissionTransition()` | [mission.state-machine.ts](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/backend/src/modules/missions/mission.state-machine.ts) |
| Canonical stage mapping | `toCanonicalStage()` (defined, **underused** on frontend) | [mission.state-machine.ts:67-128](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/backend/src/modules/missions/mission.state-machine.ts#L67-L128) |
| Assignment subsystem state | `ambulance_assignments.assignment_status` | `ambulance-recommendation.service.ts`, `mission-lifecycle.service.ts` |
| Referral subsystem state | `referral_requests.status` + `arrival_status` | `referral.service.ts` |
| Handover subsystem state | `referral_handover_records.handover_status` | `mission-lifecycle.service.ts` |
| Escalation overlay (non-destructive) | `care_missions.has_active_escalation` + `mission_exceptions` | `mission-lifecycle.service.ts:345` |
| Mission timeline (append-only) | `mission_events` (trigger-protected) | `mission.service.ts`, `mission-lifecycle.service.ts` |
| Status history | `mission_status_history` | Written on transitions (not always via helper) |
| Audit log | `audit_events` | Written alongside lifecycle transitions |
| Realtime fanout | `missionOutboxBus` + Redis Pub/Sub + `missionSseManager` | `mission.outbox.ts`, `redis-pubsub.ts`, `missionSseManager.ts` |

---

## C. Complete Care Mission Lifecycle (Code-Verified)

| # | Stage | Classification | Primary API / Service | Notes |
|---|---|---|---|---|
| 1 | Emergency request creation | Implemented and verified | `POST /api/v1/public/intake` → `createCareMission()` | Atomic tx, `event_idempotency_records`, 112/108 fallback |
| 2 | Care Mission creation | Implemented and verified | `POST /api/v1/missions` / intake | Issues unique `mission_code`, hashed public status token |
| 3 | Dispatcher visibility | Implemented and verified | `GET /api/v1/missions/`, `/operations/board`, `/command-centre/overview` | In-app dispatcher notification emitted |
| 4 | Ambulance recommendation | Implemented and verified | `POST .../recommendations/evaluate` | 8 mandatory gates before ranking |
| 5 | Ambulance accept / reject | Partially implemented | `POST .../accept`, `override-coverage`; `assignment_decline_reasons` | Dispatch accept works; crew reject UI absent |
| 6 | Ambulance assignment | Implemented and verified | `ambulance-recommendation.service.ts:996` | Sets `ASSIGNMENT_PENDING` (omits canonical pre-assign states) |
| 7 | Crew acknowledgement | Implemented (unvalidated bypass) | `POST /missions/:id/acknowledge` → `acknowledgeMissionAssignment()` | Enforces assigned crew, **bypasses `validateMissionTransition()`** |
| 8 | Journey initiation | Implemented and verified | `POST /missions/:id/transitions` | Validated via matrix (`CREW_ACKNOWLEDGED` → `EN_ROUTE_TO_PATIENT`) |
| 9 | Patient pickup | Implemented and verified | `POST /missions/:id/transitions` | `ON_SCENE` → `PATIENT_CONTACT_CONFIRMED` |
| 10 | Hospital recommendations | Implemented and verified | `GET /missions/:id/hospitals/recommendations` | Separates capability truth from capacity |
| 11 | Hospital accept / reject | Implemented and verified | `POST /referrals/:id/accept|decline|request-clarification` | Optimistic version check on referral; **omits mission version bump** |
| 12 | Ambulance arrival at hospital | Implemented (unvalidated bypass) | `POST /missions/:id/arrival` → `recordHospitalArrival()` | Sets `ARRIVED_AT_HOSPITAL`; **bypasses `validateMissionTransition()`** |
| 13 | Patient handover | Implemented and verified | `handover/initiate`, `acknowledge`, `complete` | Requires prior hospital ack; `completeHandover()` skips terminal check |
| 14 | Clinical assessment | Implemented and verified | `POST /clinicians/packets/:id/notes|review` | Append-only clinician review & notes |
| 15 | Referral creation | Implemented (state overwrite bug) | `POST /missions/:id/referrals` | Linked to Care Mission ID; **overwrites active response state** |
| 16 | Referral accept / reject | Implemented and verified | `POST /referrals/:id/accept|decline` | Explicit decision + audit |
| 17 | Inter-hospital transfer | Partially implemented | `POST /missions/:id/destination-change` + new referral | Preserves accepted referral (`DESTINATION_CHANGE_PENDING`), **skips terminal check** |
| 18 | Mission completion | Implemented and verified | `POST /missions/:id/transitions` → `MISSION_COMPLETED`/`CLOSED` | Requires `closureEvidenceRef` or `authorizedExceptionReason` |
| 19 | Cancellation & recovery | Partially implemented | `POST /missions/:id/transitions` → `CANCELLED`/`MISSION_CANCELLED`, `reassess` | Reason required; **other endpoints still mutate cancelled missions** |

---

## D. Existing State-Transition Matrix

The database CHECK constraint (`0011_mission_lifecycle_and_handover.sql`) and `MISSION_TRANSITIONS` ([mission.state-machine.ts:144-352](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/backend/src/modules/missions/mission.state-machine.ts#L144-L352)) contain **48 states** grouped into 4 clusters:

| Cluster | Persisted States (Legacy + Canonical) | Authorized Roles (Matrix) | Primary Transition APIs |
|---|---|---|---|
| **Intake & Pre-Allocation** | `RECEIVED`, `CREATED`, `INTAKE_REVIEW`, `ASSESSING`, `AWAITING_RESOURCE_RECOMMENDATION`, `AWAITING_ALLOCATION`, `RECOMMENDATION_READY`, `RESOURCE_RECOMMENDED`, `AWAITING_DISPATCHER_DECISION` | `DISPATCHER`, `ADMIN` | `createCareMission`, `POST /transitions`, `POST .../accept` |
| **Assignment & Field Response** | `ASSIGNMENT_PENDING`, `ASSIGNED`, `RESOURCE_ASSIGNED`, `CREW_ACKNOWLEDGED`, `EN_ROUTE_TO_PICKUP`, `EN_ROUTE_TO_PATIENT`, `ARRIVED_AT_PICKUP`, `ON_SCENE`, `PATIENT_ONBOARD`, `PATIENT_PICKED_UP`, `PATIENT_CONTACT_CONFIRMED`, `TRANSPORT_DECISION_RECORDED` | `AMBULANCE_CREW`, `DISPATCHER`, `ADMIN` (+ `CLINICIAN`/`HOSPITAL` on pickup/onboard) | `POST /acknowledge`, `POST /transitions` |
| **Facility / Transport / Handover** | `FACILITY_COORDINATION_PENDING`, `REFERRAL_PENDING`, `DESTINATION_CHANGE_PENDING`, `FACILITY_ACCEPTED`, `DESTINATION_ACCEPTED`, `EN_ROUTE_TO_FACILITY`, `EN_ROUTE_TO_HOSPITAL`, `TRANSPORTING`, `ARRIVED_AT_FACILITY`, `ARRIVED_AT_HOSPITAL`, `AT_RECEIVING_FACILITY`, `HANDOVER_PENDING`, `HANDOVER_IN_PROGRESS`, `HANDED_OVER`, `HANDOVER_COMPLETE`, `HANDOVER_COMPLETED` | `HOSPITAL`, `CLINICIAN`, `AMBULANCE_CREW`, `DISPATCHER`, `ADMIN` (`HANDOVER_IN_PROGRESS`→`HANDOVER_COMPLETED`: `HOSPITAL`/`ADMIN` only) | `POST /referrals`, `POST /referrals/:id/accept`, `POST /arrival`, `POST /handover/*`, `POST /destination-change` |
| **Exceptions & Terminal** | `ESCALATED`, `MISSION_ESCALATED`, `ESCALATED_NO_ELIGIBLE_RESOURCE`, `NO_ELIGIBLE_RESOURCE`, `ALLOCATION_FAILED`, `CREW_UNAVAILABLE`, `UNRESOLVED`, `CLOSED`, `MISSION_COMPLETED`, `CANCELLED`, `MISSION_CANCELLED` | `DISPATCHER`, `ADMIN` (terminal: `nextStates: []`) | `POST /transitions`, `POST /escalations` |

### Key Matrix Deficiencies Found
- **Duplicate/ambiguous pairs:** `RECEIVED`/`CREATED`, `ASSIGNED`/`RESOURCE_ASSIGNED`, `EN_ROUTE_TO_PICKUP`/`EN_ROUTE_TO_PATIENT`, `ARRIVED_AT_PICKUP`/`ON_SCENE`, `PATIENT_PICKED_UP`/`PATIENT_ONBOARD`/`PATIENT_CONTACT_CONFIRMED`, `EN_ROUTE_TO_FACILITY`/`EN_ROUTE_TO_HOSPITAL`/`TRANSPORTING`, `ARRIVED_AT_FACILITY`/`ARRIVED_AT_HOSPITAL`/`AT_RECEIVING_FACILITY`, `HANDOVER_PENDING`/`HANDOVER_IN_PROGRESS`, `HANDED_OVER`/`HANDOVER_COMPLETE`/`HANDOVER_COMPLETED`, `CLOSED`/`MISSION_COMPLETED`, `CANCELLED`/`MISSION_CANCELLED`, `ESCALATED`/`MISSION_ESCALATED`.
- **Bypassed validation (12/13 write sites):** `mission-lifecycle.service.ts` lines `214`, `345`, `460`, `593`, `695`, `834`, `1040`; `referral.service.ts` lines `630`, `1116`; `ambulance-recommendation.service.ts` line `996`.
- **Subsystem leakage:** `FACILITY_COORDINATION_PENDING`, `REFERRAL_PENDING`, `FACILITY_ACCEPTED`, `DESTINATION_ACCEPTED`, and `DESTINATION_CHANGE_PENDING` overwrite the ambulance transport progress inside `care_missions.current_state`.
- **Incomplete pre-state allowlists:** `referral.service.ts:618` and `ambulance-recommendation.service.ts:986` only list legacy states, missing canonical Prompt 08 states.

---

## E. Single Care Mission ID Integrity

Verified in Phase 2 live read-only PGlite inspection (`infrastructure/pglite-data/`):
- **Single central record:** `care_missions.id` (UUID) + `care_missions.mission_code` (`UNIQUE`).
- **One-to-one intake:** `care_missions.emergency_request_id` is `NOT NULL UNIQUE REFERENCES emergency_requests(id)`.
- **Zero orphaned records** across `emergency_requests`, `patient_profiles`, `incident_location_records`, `ambulance_assignments`, `mission_events`, `referral_requests`, `referral_packets`, `family_referral_requests`, and `audit_events`.
- **No accidental duplicate mission creation** found in normal flows; duplicate intake detection flags `mission_duplicate_signals` without auto-merging or suppressing either emergency.
- **Note:** `mission_events` has nullable `tenant_id` for pre-0007 compatibility (all queries join `care_missions.tenant_id` or scope explicitly).

---

## F. Duplicate and Concurrent Update Analysis

| Mechanism | Present? | Where / Gap |
|---|---|---|
| DB Transactions | **Yes** | All mutating mission/referral/allocation paths use `db.withTransaction(...)` |
| Row Locking (`FOR UPDATE`) | **Yes** | `transitionMissionState`, `acknowledgeMissionAssignment`, `escalateMission`, `updateMissionEta`, `recordHospitalArrival`, `initiateHandover`, `acknowledgeHandover`, `completeHandover` |
| Optimistic Concurrency (`expectedVersion`) | **Partial** | Enforced in `transitionMissionState`, **missing** in `referral.service.ts` (lines `630`, `1116` don't even bump `current_version_number`!) and optional on lifecycle endpoints |
| Idempotency Keys | **Partial** | Checked in `createCareMission`, `recordMissionEvent`, `acknowledgeMissionAssignment`, `escalateMission`, `requestDestinationChange`, `acceptOrOverrideRecommendation`; **missing check** in `updateMissionEta`, `recordHospitalArrival`, `initiateHandover` |
| Unique DB Constraint on `mission_events.idempotency_key` | **No / Unverified** | Pre-check in app code is vulnerable to tight concurrent race without partial unique index `(care_mission_id, idempotency_key) WHERE idempotency_key IS NOT NULL` |
| Event Sequence Numbers | **No** | Ordered by `(event_occurred_at ASC, received_at ASC)` — identical-millisecond events can tie |
| SSE Deduplication | **Yes** | Client `missionSseManager` keeps bounded `seenIds` (`MAX_SEEN_IDS = 500`) |

---

## G. Six-Workspace Synchronization Analysis

| Workspace | API / Data Source | Displayed Status Field | SSE? | Polling Interval | Risk of Contradiction |
|---|---|---|---|---|---|
| **Patient** | `patient.service` (`/me/missions`) | Raw `current_state` | **No** | Manual / reload | **Medium** — sees stale status until refresh; no `toCanonicalStage()` |
| **Dispatcher** | `command-centre.service`, `MissionOperationsPanel` | Raw `currentState` | Yes (via `MissionOperationsPanel`) | `30s` (or adaptive fallback) | **Low–Medium** — raw legacy vs canonical mix |
| **Ambulance Crew** | `crew.service` (`/me/workspace`) | Raw `mission.currentState · vN` | Yes (`useMissionSse`) | Adaptive (`pollMs`) | **Low** — `MissionOperationsPanel` has hardcoded legacy+canonical arrays |
| **Hospital** | `hospital-ops.service`, `referrals.service` | Referral `status` + arrival status | **No** | `30s` | **Medium** — delay up to 30s on incoming/mission state changes |
| **Clinician** | `clinician.service`, `coordination.service` | Raw `m.current_state` | Yes (`useMissionSse`) | Adaptive interval | **Low** — strictly `CLINICIAN`-org scoped (Phase 1B) |
| **Administrator** | `admin.service` (`/overview`, `/ecosystem/*`) | Aggregated DB counts | No | `30s` | **Low** — oversight view, 30s freshness acceptable |

*Timestamps:* Returned by backend APIs, but stale-data age banners are inconsistent across Patient and Hospital dashboards.

---

## H. Failure, Cancellation and Recovery Analysis

| Failure Scenario | Current Behavior | Consistent? | Gap / Needed Improvement |
|---|---|---|---|
| Ambulance unavailable before assign | Excluded by 8-gate eligibility engine | Yes | Good |
| Ambulance rejects after proposal | `assignment_decline_reasons` exists; no crew reject UI | Partial | Add crew reject endpoint + auto-fallback trigger (Phase 6) |
| Hospital declines referral | Referral `DECLINED` with reason; mission stays editable | Yes | Clear; verify UI prompts re-referral cleanly |
| Mission cancelled during active op | `transitionMissionState` requires reason & locks terminal | **No** | Other lifecycle endpoints (`acknowledge`, `arrival`, `eta`, `escalate`, `destinationChange`) bypass `TERMINAL_STATES`! |
| Crew loses connectivity | SSE retries 5× → `POLLING FALLBACK`; offline → `CONNECTION UNAVAILABLE` | Yes | Client offline mutation queue deferred to Phase 14 |
| Hospital response delayed | Remains `PENDING` until manual cancel/supersede | Yes | Automated expiry sweep needed (no background timer yet) |
| Referral rejected / transfer fails | Original accepted referral preserved on `destination-change` | Yes | `destination-change` lacks terminal-state check |
| DB failure mid-transition | Atomic transaction rolls back cleanly (`resilience.test.ts`) | Yes | Good |
| User repeats action after timeout | Deduplicated where `idempotencyKey` checked | **Partial** | Add pre-checks to `updateMissionEta`, `recordHospitalArrival`, `initiateHandover` |

---

## I. Event Timeline and Audit Analysis

- **Append-only protection:** `mission_events` preserves `trg_mission_events_append_only` (blocks `UPDATE`/`DELETE`).
- **Actor & provenance:** Captures `actor_user_id`, `actor_role`, `organization_id`, `source`, `schema_version`, `reason`, `previous_state`, `new_state`, `evidence_reference`, `visibility_scope`, `event_occurred_at`, `received_at`.
- **Privacy:** `visibility_scope` supports `PUBLIC_STATUS`, `PATIENT_VISIBLE`, `CARE_TEAM`, `INTERNAL`; patient & public endpoints minimize PII.
- **Gaps identified:**
  1. `recordMissionEvent()` ([mission.service.ts:911-943](file:///Users/abhinavupadhyay/Documents/LIFELINE_GRID/backend/src/modules/missions/mission.service.ts#L911-L943)) skips inserting into `mission_outbox_events`.
  2. No monotonic per-mission sequence column (`sequence_number`) for deterministic ordering of same-millisecond events.
  3. No DB-level partial unique index guaranteeing race-free `(care_mission_id, idempotency_key)` deduplication.

---

## J. Freshness and Expiry Analysis

| Mechanism | Existing Policy | Status |
|---|---|---|
| Crew Duty / Shift Check-In | `120 min` max verified age (`150 min` stale) | **Enforced** — preserve untouched! |
| TRUSTNET Evidence Passports | 5 states: `VERIFIED_CURRENT`, `REPORTED`, `STALE`, `UNKNOWN`, `SUSPENDED` | **Enforced** via `sweepExpiredPassports` + live eligibility check |
| Hospital Capacity Snapshot | Expires per `facility_capacity_records.expires_at` (`30m` policy in core) | **Enforced** in `hospital-matching.service.ts` |
| Referral Token | `referral_tokens.expires_at`, SHA-256 hashed | **Enforced** (`0` plaintext tokens) |
| Recommendation TTL | `RECOMMENDATION_TTL_MINUTES` + live revalidation on accept | **Enforced** |
| Hospital Acceptance Validity | No automated staleness warning when accepted hospital capacity expires post-acceptance | **Missing** (advisory check recommended) |
| Mission Assignment Freshness | No automated warning when assigned crew stops acknowledging / loses check-in | **Missing** (advisory alert, never auto-cancel!) |
| Stale Frontend Display | Polling fallback shown on SSE failure; no "last updated X min ago" warning on Patient/Hospital cards | **Partial** |

---

## K. Identified Bugs and Risks Summary

| ID | Severity | Location | Issue |
|---|---|---|---|
| `BUG-SM-01` | **HIGH** | `mission-lifecycle.service.ts` (`214`, `593`, `695`, `1040`) | Bypasses `validateMissionTransition()` & `TERMINAL_STATES` |
| `BUG-SM-02` | **HIGH** | `referral.service.ts` (`630`, `1116`) | Updates `care_missions.current_state` without bumping `current_version_number` |
| `BUG-SM-03` | **HIGH** | `referral.service.ts:618`, `ambulance-recommendation.service.ts:986` | Omits canonical Prompt 08 states; referral creation clobbers active transport state |
| `BUG-SM-04` | **MEDIUM** | `mission-lifecycle.service.ts` (`345`, `460`) | Allows escalations & ETA updates on terminal (`CLOSED`/`CANCELLED`) missions |
| `BUG-SM-05` | **MEDIUM** | `mission-lifecycle.service.ts:460`, `mission.service.ts:911` | Missing `idempotencyKey` pre-checks & missing `mission_outbox_events` write in `recordMissionEvent()` |
| `BUG-SM-06` | **MEDIUM** | `PatientDashboardPage`, `HospitalDashboardPage`, dashboards | Missing SSE subscription & raw legacy/canonical state string display |
| `RISK-SM-07` | **LOW** | `mission_events` ordering | Same-millisecond event ties without monotonic `sequence_number` |

---

## L. Proposed Target State Machine

**Core Design Principle:** Keep **one authoritative `care_missions.current_state`** for the emergency journey, and **stop overwriting it with subsystem states**!

### L.1 Clean Canonical Mission Lifecycle (13 Core + 4 Exception/Terminal = 17 Canonical States)
1. `CREATED` *(alias: `RECEIVED`)*
2. `AWAITING_ALLOCATION` *(aliases: `INTAKE_REVIEW`, `ASSESSING`, `AWAITING_RESOURCE_RECOMMENDATION`, `AWAITING_DISPATCHER_DECISION`)*
3. `RESOURCE_RECOMMENDED` *(alias: `RECOMMENDATION_READY`)*
4. `RESOURCE_ASSIGNED` *(aliases: `ASSIGNMENT_PENDING`, `ASSIGNED`)*
5. `CREW_ACKNOWLEDGED`
6. `EN_ROUTE_TO_PATIENT` *(alias: `EN_ROUTE_TO_PICKUP`)*
7. `ON_SCENE` *(alias: `ARRIVED_AT_PICKUP`)*
8. `PATIENT_CONTACT_CONFIRMED` *(aliases: `PATIENT_ONBOARD`, `PATIENT_PICKED_UP`)*
9. `TRANSPORT_DECISION_RECORDED`
10. `EN_ROUTE_TO_HOSPITAL` *(aliases: `EN_ROUTE_TO_FACILITY`, `TRANSPORTING`)*
11. `ARRIVED_AT_HOSPITAL` *(aliases: `ARRIVED_AT_FACILITY`, `AT_RECEIVING_FACILITY`)*
12. `HANDOVER_IN_PROGRESS` *(alias: `HANDOVER_PENDING`)*
13. `HANDOVER_COMPLETED` *(aliases: `HANDED_OVER`, `HANDOVER_COMPLETE`)*
14. **Terminal:** `MISSION_COMPLETED` *(alias: `CLOSED`)*, `MISSION_CANCELLED` *(alias: `CANCELLED`)*
15. **Non-terminal Exception States:** `NO_ELIGIBLE_RESOURCE`, `ALLOCATION_FAILED`, `CREW_UNAVAILABLE`, `MISSION_ESCALATED`, `UNRESOLVED` *(prefer `has_active_escalation` overlay so active field progress is never erased!)*

### L.2 Separated Subsystem States (Never Overwrite `care_missions.current_state`)
- **Ambulance assignment:** `ambulance_assignments.assignment_status` (`OFFERED` → `ACCEPTED`/`DECLINED` → `EN_ROUTE_TO_PICKUP` → `AT_PICKUP` → `TRANSPORTING` → `AT_HOSPITAL` → `COMPLETED`)
- **Hospital referral & destination change:** `referral_requests.status` (`PENDING` → `NEEDS_CLARIFICATION` → `ACCEPTED`/`DECLINED`/`CANCELLED`/`EXPIRED`) + `destination_change_pending_referral_id` pointer
- **Clinical assessment:** `referral_review_records` / `referral_packets` (never mutates mission state)
- **Handover:** `referral_handover_records.handover_status` (`HANDOVER_IN_PROGRESS` → `ACKNOWLEDGED` → `HANDOVER_COMPLETED`)

### L.3 Central Transition Guard Helper (Backward-Compatible, Zero Breaking Changes)
Create one shared internal helper `assertAndApplyMissionTransition(tx, ...)` inside `mission.service.ts` (or `mission-transition.helper.ts`) that:
1. Locks `care_missions` with `FOR UPDATE`.
2. Checks `TERMINAL_STATES` and calls `validateMissionTransition()` (accepting canonical & legacy aliases via `toCanonicalStage()`!).
3. Increments `current_version_number` atomically on every state change.
4. Writes `mission_status_history`, `mission_events`, `mission_outbox_events`, and `audit_events` inside the **same transaction**.
5. Publishes to `missionOutboxBus` **strictly after commit**.

---

## M. Phase 3B Implementation Plan (Smallest Safe Sequence)

| Step | Change | Files Likely to Change | Migration? |
|---|---|---|---|
| **3B-1** | Add centralized `assertAndApplyMissionTransition` helper + terminal guard helper; wire into `acknowledgeMissionAssignment`, `recordHospitalArrival`, `initiateHandover`, `completeHandover`, `requestDestinationChange`, `escalateMission`, `updateMissionEta` | `backend/src/modules/missions/mission.state-machine.ts`, `mission.service.ts`, `mission-lifecycle.service.ts` | **No** |
| **3B-2** | Fix `referral.service.ts` (`630`, `1116`) & `ambulance-recommendation.service.ts` (`986`) to support canonical states, always bump `current_version_number`, and **stop overwriting** active field response states when creating/accepting referrals | `backend/src/modules/referrals/referral.service.ts`, `backend/src/modules/allocation/ambulance-recommendation.service.ts` | **No** |
| **3B-3** | Add missing `idempotencyKey` pre-checks (`updateMissionEta`, `recordHospitalArrival`, `initiateHandover`) + write `mission_outbox_events` in `recordMissionEvent()` | `backend/src/modules/missions/mission-lifecycle.service.ts`, `mission.service.ts` | **No** |
| **3B-4** | Add optional partial unique index on `mission_events (care_mission_id, idempotency_key) WHERE idempotency_key IS NOT NULL` + optional `sequence_number` if needed *(defer unless race test demands)* | New `database/migrations/0015_*.sql` (+ `down/0015_down.sql`) | **Optional** |
| **3B-5** | Add consistent `toCanonicalStage()` display labels helper on frontend + add `useMissionSse` to `HospitalDashboardPage` (and `PatientDashboardPage` for active patient-owned mission) + honest "last updated" timestamp badge | `frontend/src/utils/mission-status.ts`, `PatientDashboardPage.tsx`, `HospitalDashboardPage.tsx`, `AmbulanceDashboardPage.tsx`, `ClinicianDashboardPage.tsx` | **No** |
| **3B-6** | Add non-destructive freshness warnings (stale hospital capacity after acceptance; stale crew check-in on assigned mission) without changing the 2h crew-duty rule or auto-cancelling | `backend/src/modules/missions/mission.service.ts`, `MissionOperationsPanel.tsx` | **No** |
| **3B-7** | Add comprehensive Phase 3B regression tests (Section N) and run full Vitest + Playwright suite | `backend/tests/phase3b-state-machine.test.ts`, `tests/frontend/` | **No** |

*Zero new npm dependencies required. Existing PGlite & PostgreSQL compatibility preserved.*

---

## N. Missing Test Coverage

1. **Terminal-state guard tests:** Calling `acknowledge`, `arrival`, `eta`, `escalate`, `destination-change`, and `completeHandover` on `CLOSED`/`CANCELLED`/`MISSION_COMPLETED`/`MISSION_CANCELLED` missions must return `409 TERMINAL_STATE`.
2. **Version bump tests:** Referral create & accept must increment `care_missions.current_version_number` (or leave state untouched while keeping version consistent) so stale `expectedVersion` transitions fail with `409 CONCURRENT_MODIFICATION`.
3. **Canonical-state parity tests:** Creating a referral or accepting a recommendation while a mission is in `AWAITING_ALLOCATION`, `RESOURCE_RECOMMENDED`, `EN_ROUTE_TO_PATIENT`, or `ON_SCENE` must NOT clobber active field progress.
4. **Duplicate concurrent request tests:** Simultaneous `POST /events` / `POST /eta` / `POST /arrival` / `POST /handover/initiate` with identical `idempotencyKey` must create exactly 1 record.
5. **Cross-tenant & negative role tests:** Foreign-tenant and wrong-role calls to every lifecycle mutation endpoint (`403`/`404`).
6. **Same-millisecond timeline ordering & full history reconstruction test.**
7. **Live Hospital & Patient SSE + polling fallback + stale timestamp banner E2E tests.**
8. **Single continuous Playwright E2E:** Intake → recommend → assign → crew ack → en-route → hospital accept → arrival → handover → complete → verify all 6 workspaces agree.

---

## O. Phase 3 Requirement Traceability

| Original Phase 3 Requirement | Covered By |
|---|---|
| Strengthen single Care Mission lifecycle | `3B-1`, `3B-2`, Section L |
| Verify valid state transitions | Section D + `3B-1` central helper |
| Synchronize status across Patient, Dispatcher, Crew, Hospital, Clinician | Section G + `3B-5` |
| Improve event timelines & audit histories | Section I + `3B-3` + `3B-4` |
| Handle duplicate requests & conflicting updates | Section F + `3B-2` + `3B-3` + `3B-4` |
| Improve failure recovery for rejected/cancelled/interrupted missions | Section H + `3B-1` + `3B-2` |
| Add automated freshness & expiry checks where appropriate | Section J + `3B-6` |

---

## P. Files Inspected
- `backend/src/modules/missions/mission.state-machine.ts`
- `backend/src/modules/missions/mission.outbox.ts`
- `backend/src/modules/missions/mission.service.ts`
- `backend/src/modules/missions/mission-lifecycle.service.ts`
- `backend/src/modules/referrals/referral.service.ts`
- `backend/src/modules/allocation/ambulance-recommendation.service.ts`
- `database/migrations/0002_trustnet_and_missions.sql`
- `database/migrations/0007_care_mission_orchestrator.sql`
- `database/migrations/0011_mission_lifecycle_and_handover.sql`
- `frontend/src/pages/PatientDashboardPage.tsx`, `DispatcherDashboardPage.tsx`, `AmbulanceDashboardPage.tsx`, `HospitalDashboardPage.tsx`, `ClinicianDashboardPage.tsx`, `AdminDashboardPage.tsx`
- `frontend/src/components/missions/MissionOperationsPanel.tsx`
- `backend/tests/missions.test.ts`, `backend/tests/lifecycle.test.ts`, `backend/tests/resilience.test.ts`

---

## Q. Files Modified
**None.** (Strictly read-only audit; only this report `phase3A_care_mission_state_machine_audit.md` was created.)

---

## R. Database Changes
**None.** (Zero migrations created or run, zero records modified, working PGlite DB, backup, and corrupted archive untouched.)

---

## S. Final Status

**Phase 3A Status:** **COMPLETED (Audit & Design Only)**  
Ready for review and explicit approval before starting **Phase 3B**.
