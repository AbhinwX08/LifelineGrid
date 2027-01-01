# LIFELINE GRID — Implemented Workflow State Matrix (Part 3)

**Source of Truth:** `backend/src/modules/missions/mission.state-machine.ts` & `backend/src/modules/referrals/referral.types.ts`  
**Note:** Only implemented states are listed below. Legacy Prompt 02–07 states map to canonical Prompt 08 stages via `toCanonicalStage()`.

---

## 1. Care Mission States (Canonical Operational Flow + Exceptions)

| State | Meaning | Allowed Next States | Allowed Roles | Key Backend Validation / Side Effects |
| --- | --- | --- | --- | --- |
| `RECEIVED` / `CREATED` | New emergency intake persisted | `INTAKE_REVIEW`, `AWAITING_ALLOCATION`, `RESOURCE_RECOMMENDED`, `ESCALATED`, `CANCELLED` | `DISPATCHER`, `ADMIN` | Validated intake, unique `CM-*` code, outbox event |
| `AWAITING_ALLOCATION` / `ASSESSING` | Ready for ambulance evaluation | `RESOURCE_RECOMMENDED`, `RESOURCE_ASSIGNED`, `NO_ELIGIBLE_RESOURCE`, `ALLOCATION_FAILED`, `MISSION_ESCALATED`, `CANCELLED` | `DISPATCHER`, `ADMIN` | Runs 8-gate eligibility engine |
| `RESOURCE_RECOMMENDED` | Candidate units ranked | `RESOURCE_ASSIGNED`, `NO_ELIGIBLE_RESOURCE`, `ALLOCATION_FAILED`, `MISSION_ESCALATED`, `CANCELLED` | `DISPATCHER`, `ADMIN` | Advisory score never overrides mandatory gates |
| `RESOURCE_ASSIGNED` / `ASSIGNMENT_PENDING` / `ASSIGNED` | Assignment offer bound to ambulance | `CREW_ACKNOWLEDGED`, `CREW_UNAVAILABLE`, `AWAITING_ALLOCATION`, `MISSION_ESCALATED`, `CANCELLED` | `DISPATCHER`, `AMBULANCE_CREW`, `ADMIN` | `withTransaction`, `FOR UPDATE`, duplicate prevention |
| `CREW_ACKNOWLEDGED` | Crew explicitly accepted assignment | `EN_ROUTE_TO_PATIENT`, `EN_ROUTE_TO_PICKUP`, `CREW_UNAVAILABLE`, `MISSION_ESCALATED`, `CANCELLED` | `AMBULANCE_CREW`, `DISPATCHER`, `ADMIN` | Updates acknowledgement timestamp; never mutates referral |
| `EN_ROUTE_TO_PATIENT` | Crew traveling to pickup | `ON_SCENE`, `ARRIVED_AT_PICKUP`, `MISSION_ESCALATED`, `CANCELLED` | `AMBULANCE_CREW`, `DISPATCHER`, `ADMIN` | Never auto-advances on ETA expiry |
| `ON_SCENE` | Arrived at patient location | `PATIENT_CONTACT_CONFIRMED`, `PATIENT_ONBOARD`, `MISSION_ESCALATED`, `CANCELLED` | `AMBULANCE_CREW`, `DISPATCHER`, `ADMIN` | Rejects direct jump to `EN_ROUTE_TO_HOSPITAL` (`400`) |
| `PATIENT_CONTACT_CONFIRMED` | Physical contact recorded | `TRANSPORT_DECISION_RECORDED`, `FACILITY_COORDINATION_PENDING`, `DESTINATION_CHANGE_PENDING`, `EN_ROUTE_TO_HOSPITAL`, `CANCELLED` | `AMBULANCE_CREW`, `DISPATCHER`, `CLINICIAN`, `ADMIN` | Distinct event + timestamp |
| `TRANSPORT_DECISION_RECORDED` | Transport plan logged | `EN_ROUTE_TO_HOSPITAL`, `FACILITY_COORDINATION_PENDING`, `DESTINATION_CHANGE_PENDING`, `MISSION_ESCALATED`, `CANCELLED` | `AMBULANCE_CREW`, `DISPATCHER`, `ADMIN` | Keeps destination synchronized |
| `FACILITY_COORDINATION_PENDING` / `REFERRAL_PENDING` | Awaiting hospital response | `FACILITY_ACCEPTED`, `DESTINATION_ACCEPTED`, `DESTINATION_CHANGE_PENDING`, `EN_ROUTE_TO_HOSPITAL`, `UNRESOLVED`, `CANCELLED` | `HOSPITAL`, `CLINICIAN`, `DISPATCHER`, `ADMIN` | Allows crew ack safely without altering referral |
| `FACILITY_ACCEPTED` / `DESTINATION_ACCEPTED` | Hospital accepted referral | `EN_ROUTE_TO_HOSPITAL`, `ARRIVED_AT_HOSPITAL`, `DESTINATION_CHANGE_PENDING`, `MISSION_ESCALATED` | `AMBULANCE_CREW`, `DISPATCHER`, `HOSPITAL`, `ADMIN` | Required before handover completion (`409` guard) |
| `EN_ROUTE_TO_HOSPITAL` / `TRANSPORTING` | En route to receiving facility | `ARRIVED_AT_HOSPITAL`, `DESTINATION_CHANGE_PENDING`, `MISSION_ESCALATED` | `AMBULANCE_CREW`, `DISPATCHER`, `HOSPITAL`, `ADMIN` | Updates arrival ETA estimate (simulated) |
| `ARRIVED_AT_HOSPITAL` / `AT_RECEIVING_FACILITY` | Arrived at receiving ER | `HANDOVER_IN_PROGRESS`, `HANDOVER_PENDING`, `MISSION_ESCALATED` | `AMBULANCE_CREW`, `HOSPITAL`, `DISPATCHER`, `ADMIN` | Enables handover initiation |
| `HANDOVER_IN_PROGRESS` / `HANDOVER_PENDING` | Handover initiated, awaiting ack | `HANDOVER_COMPLETED`, `MISSION_ESCALATED` | **`HOSPITAL`, `ADMIN`** (for completion) | Explicit hospital acknowledgement required |
| `HANDOVER_COMPLETED` / `HANDED_OVER` | Care transferred to hospital | `MISSION_COMPLETED`, `CLOSED` | `DISPATCHER`, `HOSPITAL`, `ADMIN` | `requiresEvidenceOnClose: true` |
| `MISSION_COMPLETED` / `CLOSED` / `CANCELLED` / `MISSION_CANCELLED` | **Terminal states** | *(none)* | Locked | Immutable terminal closure |
| `NO_ELIGIBLE_RESOURCE` / `MISSION_ESCALATED` / `ESCALATED` | Exception states | Re-evaluation / `UNRESOLVED` / `CANCELLED` | `DISPATCHER`, `ADMIN` | `requiresReason: true` |

---

## 2. Hospital Referral Statuses (`referral.types.ts`)

| State | Meaning | Allowed Next States |
| --- | --- | --- |
| `DRAFT` | Unsubmitted referral | `PENDING`, `CANCELLED` |
| `SUBMITTED` | Submitted to facility queue | `PENDING`, `ACCEPTED`, `DECLINED`, `NEEDS_CLARIFICATION`, `CAPACITY_UNCONFIRMED`, `CANCELLED`, `EXPIRED` |
| `PENDING` | Awaiting hospital decision | `ACCEPTED`, `DECLINED`, `NEEDS_CLARIFICATION`, `CAPACITY_UNCONFIRMED`, `CANCELLED`, `EXPIRED`, `SUPERSEDED` |
| `NEEDS_CLARIFICATION` | Hospital requested more info | `PENDING`, `ACCEPTED`, `DECLINED`, `CAPACITY_UNCONFIRMED`, `CANCELLED`, `EXPIRED`, `SUPERSEDED` |
| `CAPACITY_UNCONFIRMED` | Bed capacity pending check | `PENDING`, `ACCEPTED`, `DECLINED`, `NEEDS_CLARIFICATION`, `CANCELLED`, `EXPIRED`, `SUPERSEDED` |
| `ACCEPTED` | Hospital formally accepted patient | `HANDOVER_ACKNOWLEDGED`, `CANCELLED`, `SUPERSEDED`, `WITHDRAWN` |
| `DECLINED` / `CANCELLED` / `EXPIRED` / `SUPERSEDED` / `WITHDRAWN` / `HANDOVER_ACKNOWLEDGED` | **Terminal states** | *(none)* |

- **Capacity Confirmation States (separate from acceptance):** `UNCONFIRMED`, `CONFIRMED_AVAILABLE`, `CONSTRAINED`, `DIVERTING`.
- **Arrival States:** `NOT_DISPATCHED`, `EN_ROUTE`, `ETA_UPDATED`, `ARRIVED`, `HANDOVER_INITIATED`, `HANDOVER_COMPLETED`.

---

## 3. Observed Ambulance Operational Statuses (Live Fleet DB)

Verified from live `/api/v1/fleet/relay/vehicles` (`12` total units):
- `AVAILABLE` (`5` units — dispatch-eligible only if all 8 mandatory gates pass)
- `ASSIGNED` (`1` unit)
- `TRANSPORTING` (`1` unit)
- `RETURNING` (`2` units)
- `OUT_OF_SERVICE` (`2` units — ineligible)
- `SUSPENDED` (`1` unit — ineligible)
