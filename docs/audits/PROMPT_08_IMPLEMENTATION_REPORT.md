# LIFELINE GRID — Prompt 08 Implementation Report
## Mission Lifecycle, Live Operational Tracking & Auditable Handover

**Status:** COMPLETE & VERIFIED (STOPPED before Prompt 09)
**Date:** 2026-12-25

---

## 1. Initial Inspection Findings & Schema Reuse

- **Authoritative PDF Note:** `LifelineGrid_Aftermodel.pdf` is stored as a conversation upload artifact (not inside the workspace root). Implementation strictly follows Prompt 08 scope and existing documented architecture.
- **Reused Existing Tables (Zero Duplicate Tables):**
  - `care_missions`, `mission_status_history`, `mission_events` (`trg_mission_events_append_only` preserved), `mission_outbox_events`, `mission_participants`, `mission_exceptions`, `mission_closures`, `event_idempotency_records`, `audit_events`
  - `ambulance_assignments`, `assignment_decisions`, `ambulances`, `ambulance_crews`, `crew_members`
  - `referral_requests`, `referral_tokens`, `referral_recipients`, `referral_decisions`, `referral_handover_records`
  - `notification_records`, `event_delivery_records` (reusing `dispatchInAppNotifications` from Prompt 07)
- **Existing Transition Service Extended:** Reused `transitionMission()` in `backend/src/modules/missions/mission.service.ts` and `mission.state-machine.ts` rather than creating a parallel lifecycle engine.

---

## 2. Migration & Rollback Details

- **Added:** `database/migrations/0011_mission_lifecycle_and_handover.sql` + reversible `database/migrations/down/0011_down.sql`.
  1. Expanded `care_missions_current_state_check` with canonical Prompt 08 stages (`AWAITING_ALLOCATION`, `RESOURCE_RECOMMENDED`, `RESOURCE_ASSIGNED`, `EN_ROUTE_TO_PATIENT`, `ON_SCENE`, `PATIENT_CONTACT_CONFIRMED`, `TRANSPORT_DECISION_RECORDED`, `EN_ROUTE_TO_HOSPITAL`, `ARRIVED_AT_HOSPITAL`, `HANDOVER_IN_PROGRESS`, `HANDOVER_COMPLETED`, `MISSION_COMPLETED`, `NO_ELIGIBLE_RESOURCE`, `ALLOCATION_FAILED`, `CREW_UNAVAILABLE`, `MISSION_CANCELLED`, `MISSION_ESCALATED`, `DESTINATION_CHANGE_PENDING`) while keeping all Prompt 02–07 states valid.
  2. Added ETA provenance (`latest_eta_min_seconds`, `latest_eta_max_seconds`, `latest_eta_source`, `latest_eta_is_simulated`, `latest_eta_updated_at`, `last_location_updated_at`), escalation tracking (`has_active_escalation`, `active_escalation_category`, `active_escalation_at`), and `destination_change_pending_referral_id` to `care_missions`.
  3. Added nullable `previous_state`, `new_state`, `evidence_reference` columns to append-only `mission_events`.
  4. Extended `referral_handover_records` to support `HANDOVER_IN_PROGRESS` → `ACKNOWLEDGED` → `HANDOVER_COMPLETED` (nullable `acknowledged_by_user_id` until explicit hospital acknowledgement; `handover_reference`, `sending_ambulance_id`, `initiated_by_user_id`, `initiated_at`, `acknowledged_at`, `completed_at`, `outstanding_issue`).

---

## 3. Core Behavior & Role-Based Action Matrix

| Capability | Endpoint | Allowed Role(s) | Ownership / Guard |
|---|---|---|---|
| Operational board | `GET /api/v1/missions/operations/board` | All authenticated | Jurisdiction (Dispatcher), assigned ambulance (Crew), own hospital (Hospital), minimal view (Patient) |
| Crew acknowledge receipt | `POST /api/v1/missions/:missionId/acknowledge` | `AMBULANCE_CREW` only | Must be assigned crew; adds crew to `mission_participants` idempotently; dispatchers blocked (`403`) |
| Validated transition | `POST /api/v1/missions/:missionId/transitions` | Matrix-enforced | `FOR UPDATE` + `expectedVersion` (`409`), `idempotencyKey` deduplication, crew/hospital ownership, terminal lock (`409 TERMINAL_STATE`) |
| Operational escalation | `POST /api/v1/missions/:missionId/escalations` | `AMBULANCE_CREW`, `DISPATCHER`, `HOSPITAL`, `ADMIN` | Fast structured alert; preserves current state; notifies dispatcher & accepted hospital; no diagnosis |
| ETA update with source | `POST /api/v1/missions/:missionId/eta` | `AMBULANCE_CREW`, `DISPATCHER`, `ADMIN` | Explicit `SIMULATED_HAVERSINE_FALLBACK`, `MANUAL_CREW_UPDATE`, `VERIFIED_ROUTING_PROVIDER`, or `UNAVAILABLE` |
| Guarded destination change | `POST /api/v1/missions/:missionId/destination-change` | `DISPATCHER`, `ADMIN` | Supersedes pending referral via Prompt 07 service; **never** auto-cancels an already `ACCEPTED` referral (`DESTINATION_CHANGE_PENDING`) |
| Confirm hospital arrival | `POST /api/v1/missions/:missionId/arrival` | `HOSPITAL`, `AMBULANCE_CREW`, `DISPATCHER`, `ADMIN` | Does **not** mark handover complete |
| Initiate handover | `POST /api/v1/missions/:missionId/handover/initiate` | `AMBULANCE_CREW`, `DISPATCHER`, `ADMIN` | Requires arrival state & accepted referral; sets `HANDOVER_IN_PROGRESS` |
| Acknowledge handover | `POST /api/v1/missions/:missionId/handover/acknowledge` | `HOSPITAL` only | Must match receiving hospital org (`403` otherwise) |
| Complete handover | `POST /api/v1/missions/:missionId/handover/complete` | `HOSPITAL` only | Strictly requires prior explicit hospital acknowledgement (`409 HOSPITAL_ACK_REQUIRED`) |

---

## 4. Dashboard Changes

- Added `frontend/src/services/mission-lifecycle.service.ts` and `frontend/src/components/missions/MissionOperationsPanel.tsx` wired into `WorkspaceShellPage.tsx` for `DISPATCHER`, `AMBULANCE`, `HOSPITAL`, and `PATIENT`:
  - Uses honest `30s` authenticated periodic polling (not falsely labeled WebSocket streaming; SSE `/stream` also remains available on backend).
  - Dispatcher filters (`ALL`, `AWAITING_ALLOCATION`, `AWAITING_ACK`, `EN_ROUTE`, `ON_SCENE`, `AWAITING_HANDOVER`, `ESCALATED`, `COMPLETED`).
  - Crew sees role-gated actions (`Acknowledge Mission`, `En Route to Patient`, `Arrived On Scene`, `Confirm Arrival`, `Initiate Handover`, `Escalate`, `Timeline`).
  - Hospital sees explicit `Acknowledge Handover` → `Complete Handover` steps.
  - Patient sees strictly minimized status (`ambulanceAssigned`, `receivingHospitalStatus`, ETA source, `updatedAt`) with zero internal notes or crew details.

---

## 5. Verification Results (Actual Runs)

| Command | Result | Details |
|---|---|---|
| `npm run db:reset` | PASS | Reset + applied `0001`–`0004`, `0006`–`0011` + idempotent seed (`0000`/`0005` skipped on PGlite) |
| `npm run typecheck` | PASS | Backend (`tsc --noEmit`) & Frontend (`tsc -b --noEmit`) exited `0` |
| `npm test` | PASS | **10/10 test files, 50/50 tests passed** in `11.08s` (`lifecycle` 2 end-to-end suites, `referrals` 3, `allocation` 5, `trustnet` 6, `missions` 5, `auth` 6, `health` 3, `security` 6, `prompt-06a` 4, `database` 10; 0 failed, 0 skipped) |
| `npm run build` | PASS | Backend compiled; Frontend built in `1.84s` (`dist/index.html` `0.97 kB`, `index-CrdKwBbS.css` `26.73 kB`, `index-DS_HImnS.js` `395.92 kB` / gzip `111.17 kB`) |

### Real Bug Caught & Fixed During Testing
- On the first run of `tests/lifecycle.test.ts`, `crewM4` received `403` when calling `/transitions` right after `/acknowledge` because `acknowledgeMissionAssignment` updated `ambulance_assignments.assignment_status = 'ACCEPTED'` without inserting the crew user into `mission_participants` (which `loadMissionWithAccess` enforces). Fixed idempotently inside `acknowledgeMissionAssignment`; re-run passed **50/50**.

---

## 6. Files Created or Modified

**Created:**
- `database/migrations/0011_mission_lifecycle_and_handover.sql`
- `database/migrations/down/0011_down.sql`
- `backend/src/modules/missions/mission-lifecycle.service.ts`
- `backend/tests/lifecycle.test.ts`
- `frontend/src/services/mission-lifecycle.service.ts`
- `frontend/src/components/missions/MissionOperationsPanel.tsx`
- `docs/mission-lifecycle/architecture.md`
- `docs/mission-lifecycle/state-machine.md`
- `docs/mission-lifecycle/event-catalog.md`
- `docs/mission-lifecycle/security-and-privacy.md`
- `docs/audits/PROMPT_08_IMPLEMENTATION_REPORT.md`

**Modified:**
- `backend/src/modules/missions/mission.state-machine.ts`
- `backend/src/modules/missions/mission.service.ts`
- `backend/src/modules/missions/mission.routes.ts`
- `frontend/src/pages/WorkspaceShellPage.tsx`

---

## 7. Known Limitations & Not Implemented

- **No live GPS/road routing:** ETA uses `SIMULATED_HAVERSINE_FALLBACK` or explicit `MANUAL_CREW_UPDATE`. No live vehicle tracking, traffic clearing, or external router is connected.
- **Polling vs streaming in UI:** `MissionOperationsPanel` uses `30s` authenticated polling. Backend SSE stream (`/:missionId/stream`) exists but is not yet wired into the React panel.
- **Guarded accepted destination replacement:** When an `ACCEPTED` referral already exists, `/destination-change` sets `DESTINATION_CHANGE_PENDING` and preserves the accepted hospital intact rather than auto-cancelling it; explicit manual cancellation is required before accepting a replacement.
- **In-app notifications only:** External SMS/email/push channels are not configured.
- **No browser screenshot verification:** Chrome remote debugging (`DevToolsActivePort`) is unavailable in this environment; UI components are verified via TypeScript and Vite production build only.

---

## 8. Next Step Gate

Prompt 08 is complete and verified. **Stopped before Prompt 09** awaiting user approval.
