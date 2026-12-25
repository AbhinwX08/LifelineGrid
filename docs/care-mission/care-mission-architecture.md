# Care Mission Orchestrator Architecture & Lifecycle

> **One Emergency. One Care Mission. Multiple Connected Organisations. One Auditable Journey.**

## Connected Entity Model

```mermaid
flowchart LR
  ER["Emergency Request"] --> CM["Care Mission (Canonical ID)"]
  LOC["Incident Location Record\n(Landmark / GPS + Confidence)"] --> CM
  CM --> ME["Mission Events\n(Append-Only + Corrections)"]
  CM --> EX["Mission Exceptions\n(Cases A–G)"]
  CM --> DUP["Duplicate Signals\n(Flag Only — Never Auto-Merge)"]
  CM --> OB["Transactional Outbox\n(Role-Scoped SSE)"]
  CM --> AA["Ambulance Assignments\n(Multiple Attempts)"]
  CM --> RP["Route Plans\n(Versioned Leg 1 & Leg 2)"]
  CM --> RR["Referral Attempts\n(Versioned Packets + Hashed Tokens)"]
  CM --> HO["Handover Records"]
  CM --> CL["Mission Closure\n(Evidence or Exception)"]
```

## Care Mission State Machine

```mermaid
stateDiagram-v2
  [*] --> RECEIVED
  RECEIVED --> INTAKE_REVIEW
  RECEIVED --> AWAITING_RESOURCE_RECOMMENDATION
  INTAKE_REVIEW --> AWAITING_RESOURCE_RECOMMENDATION
  AWAITING_RESOURCE_RECOMMENDATION --> AWAITING_DISPATCHER_DECISION
  AWAITING_DISPATCHER_DECISION --> ASSIGNMENT_PENDING
  ASSIGNMENT_PENDING --> CREW_ACKNOWLEDGED
  ASSIGNMENT_PENDING --> AWAITING_DISPATCHER_DECISION: Crew declined
  CREW_ACKNOWLEDGED --> EN_ROUTE_TO_PICKUP
  EN_ROUTE_TO_PICKUP --> ARRIVED_AT_PICKUP
  ARRIVED_AT_PICKUP --> PATIENT_ONBOARD
  PATIENT_ONBOARD --> FACILITY_COORDINATION_PENDING
  FACILITY_COORDINATION_PENDING --> FACILITY_ACCEPTED
  FACILITY_ACCEPTED --> EN_ROUTE_TO_FACILITY
  EN_ROUTE_TO_FACILITY --> ARRIVED_AT_FACILITY
  ARRIVED_AT_FACILITY --> HANDOVER_PENDING
  HANDOVER_PENDING --> HANDED_OVER
  HANDED_OVER --> CLOSED: Evidence required
```

## Independent State Machines

Care Mission lifecycle status is kept separate from:
- Ambulance operational status (`ambulances.operational_status`)
- Assignment status (`ambulance_assignments.assignment_status`)
- Facility referral status (`referral_requests.status`)
- Handover acknowledgement (`referral_handover_records.handover_status`)

## Implemented vs Future Integration Hooks

| Module | Status | Connection Point |
| :--- | :--- | :--- |
| Care Mission Orchestrator, Intake, Events, Exceptions, Duplicates, Public Token, SSE | **Implemented (Prompt 04)** | `backend/src/modules/missions/` |
| TRUSTNET Evidence Passport & crew check-in APIs | Future (Prompt 05) | `resource_evidence` / `verification_policies` |
| Eligibility-first Engine & Coverage Guard APIs | Future (Prompt 06) | `ambulance_recommendations` / `coverage_impact_records` |
| Routing Engine (Leg 1 & Leg 2) | Future (Prompt 07) | `route_plans` / `route_versions` / `route_legs` |
| Referral Handshake APIs | Future (Prompt 08) | `referral_requests` / `referral_tokens` / `referral_decisions` |
| Hospital Pre-Arrival, Family Care Portal, Escalation, Offline Continuity | Future (Prompts 09–12) | `mission_public_access_tokens` / `offline_sync_batches` |
