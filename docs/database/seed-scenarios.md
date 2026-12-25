# Seed Scenarios & Local Demonstration Accounts

All seed data is strictly synthetic (`is_demo = TRUE`, `[DEMO]` labels, `*.demo.lifeline.test` emails, zero real PII).

## Five Interconnected Scenarios (`backend/src/db/seed-trustnet-and-scenarios.ts`)

1. **Scenario 1 (`MSN-DEMO-001`) — Nearest Ambulance Unsuitable**:
   - `AMB-A1` is closest (180m) but `OUT_OF_SERVICE` with failed defibrillator check -> excluded.
   - `AMB-B2` has `STALE` crew duty verification (>60m policy) -> excluded pending refresh.
   - `AMB-C3` passes all 8 mandatory gates; Coverage Guard logs `WARNING` (`2 -> 1` active ALS units); Dispatcher Maya Nair selects `AMB-C3` manually.
2. **Scenario 2 (`MSN-DEMO-002`) — Hospital Decline Followed by Acceptance & Handover**:
   - Same Care Mission connects `AMB-C4`, 2-version 2-leg routes, Attempt 1 to Northgate (`REF-DEMO-NG-001`, SHA-256 hashed) -> `DECLINED` (`NO_CRITICAL_CARE_BED`), Attempt 2 to Riverview (`REF-DEMO-RV-002`, packet v2) -> `ACCEPTED` -> `HANDOVER_ACKNOWLEDGED` -> `CLOSED` with closure evidence.
3. **Scenario 3 (`MSN-DEMO-003`) — Rural Landmark-Only Location & Offline Sync**:
   - `latitude`/`longitude` are `NULL`, `location_confidence = 'NONE'`, `location_source = 'LANDMARK_ONLY'` ("Behind Old Banyan Water Tank near Bus Stop 4").
   - Duplicate event submitted twice with `idem-rural-pickup-001` -> 1 `APPLIED`, 1 `DEDUPLICATED`, 1 `synchronization_conflicts` row pending human review.
4. **Scenario 4 (`MSN-DEMO-004`) — No Eligible Resource**:
   - All nearby rural units excluded (`AMB-M5` `OUT_OF_SERVICE`, `AMB-H1` `TRANSPORTING`). `has_no_eligible_resource = TRUE`, `escalation_required = TRUE`, state `ESCALATED_NO_ELIGIBLE_RESOURCE`, zero auto-dispatch.
5. **Scenario 5 — Operator Decline Pattern Monitoring**:
   - Horizon Lifeline Fleet recorded `4` declines in 24h against threshold `3` -> `FLAGGED_FOR_REVIEW` with `auto_suspend_allowed = FALSE`.

## Local Demo Accounts (`npm run db:seed`)

> Default local-only password: `LifelineDemo!2026` (override with `DEMO_SEED_PASSWORD`). **NEVER use in production.**

| Email | Role | Sub-Role / Context | Route |
| :--- | :--- | :--- | :--- |
| `patient.kiran@demo.lifeline.test` | `PATIENT` | Own mission `MSN-DEMO-001` | `/patient` |
| `patient.meera@demo.lifeline.test` | `PATIENT` | Own mission `MSN-DEMO-003` | `/patient` |
| `dispatch.maya@demo.lifeline.test` | `DISPATCHER` | Jurisdiction `IN-DEMO-01` | `/dispatcher` |
| `provider.admin@demo.lifeline.test` | `AMBULANCE_CREW` | `PROVIDER_ADMIN` (Metro EMS) | `/ambulance` |
| `crew.c3@demo.lifeline.test` | `AMBULANCE_CREW` | `CREW_MEMBER` (`AMB-C3`) | `/ambulance` |
| `ops.horizon@demo.lifeline.test` | `AMBULANCE_CREW` | `FLEET_MANAGER` (Horizon Fleet) | `/ambulance` |
| `hospital.admin@demo.lifeline.test` | `HOSPITAL` | `HOSPITAL_ADMIN` (Riverview) | `/hospital` |
| `ed.northgate@demo.lifeline.test` | `HOSPITAL` | `REFERRAL_COORDINATOR` (Northgate) | `/hospital` |
| `ed.riverview@demo.lifeline.test` | `HOSPITAL` | `RECEIVING_CLINICIAN` (Riverview) | `/hospital` |
| `clinician.sanjay@demo.lifeline.test` | `CLINICIAN` | Referral Author (City Central) | `/clinician` |
| `admin@demo.lifeline.test` | `ADMIN` | Platform Governance (no default clinical access) | `/admin` |
| `multi.role@demo.lifeline.test` | `DISPATCHER` + `CLINICIAN` | Multi-membership workspace selector demo | `/select-workspace` |
| `pending.user@demo.lifeline.test` | `AMBULANCE_CREW` | Status: `PENDING_APPROVAL` | `/pending-approval` |
| `suspended.user@demo.lifeline.test` | `PATIENT` | Status: `SUSPENDED` | `/suspended` |
