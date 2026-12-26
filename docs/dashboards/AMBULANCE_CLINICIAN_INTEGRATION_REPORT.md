# LIFELINE GRID — Ambulance Crew + Clinician Integration Report

**Phase:** Prompt 17A — Shared Clinical Coordination System  
**Architecture Decision:** **Two independent dashboards** (`/ambulance/*` and `/clinician/*`) communicating through **one authoritative mission-linked backend coordination layer** (`/api/v1/coordination/*`) reusing existing database tables. Neither dashboard was merged or stripped of its independent identity or navigation.  
**Plan Reference:** `docs/dashboards/AMBULANCE_CLINICIAN_INTEGRATION_PLAN.md`  
**Git Safety:** Local and uncommitted (no `git commit` or `git push` performed).

---

## 1. Architecture Implemented
- **Ambulance Crew Dashboard (`/ambulance/*`)** retains all 7 original views (`Field Home`, `Active Mission`, `Navigation`, `Patient Info`, `Communication`, `Health Kit`, `Settings`) plus a dedicated **`Clinical Coordination`** section for submitting field observations, optional manual readings, responding to clinician clarifications, and checking handover readiness.
- **Clinician Dashboard (`/clinician/*`)** retains all 11 views, `ClinicianReviewPanel` (`AUDIT-ERR-01`), dual permission resolution (`AUDIT-ERR-04`), educational body-system schematic, and `VITALIS CHECK` deterministic non-AI summary, now enhanced with **real-time `useMissionSse` subscription** and rendering of **structured crew-submitted observations / unverified manual vitals** + shared **`ClinicalPacketBadge`**.
- **Shared Clinical Coordination System (`/api/v1/coordination/*`)** connects both dashboards to the exact same `care_missions`, `patient_profiles`, `referral_requests`, `referral_packets`, `referral_packet_versions`, `referral_clarifications`, `referral_review_records`, `mission_notes`, `mission_events`, `mission_outbox_events`, `notification_records`, and `audit_events` tables.

## 2. Existing Components Reused
- `missionOutboxBus` (`backend/src/modules/missions/mission.outbox.ts`) & `GET /api/v1/missions/:missionId/stream`
- `useMissionSse` (`frontend/src/hooks/useMissionSse.ts`)
- `ClinicianReviewPanel.tsx` & `AmbulanceDashboardPage.tsx`
- Existing `requireAuth`, `requireRoles`, `requireCsrf`, `validateRequest`, and `AppError`.

## 3. New Shared Components & Modules
- **Backend:** `backend/src/modules/coordination/clinical-coordination.routes.ts` (mounted at `/api/v1/coordination` in `backend/src/routes/v1.ts`)
- **Backend Integration Tests:** `backend/tests/clinical-coordination.test.ts`
- **Frontend Service:** `frontend/src/services/coordination.service.ts`
- **Shared UI Component:** `frontend/src/components/shared/ClinicalPacketBadge.tsx`
- **Crew Integration Panel:** `frontend/src/components/crew/CrewClinicalCoordinationPanel.tsx`

## 4. Database Changes
- **None.** Reused existing relational tables without duplicating patients, missions, or clinical packets. Prior packet versions remain immutable and append-only in `referral_packet_versions`; clinician notes/reviews are never overwritten by crew updates.

## 5. API Changes (`/api/v1/coordination/*`)
| Endpoint | Allowed Role | Behavior & Safeguards |
|---|---|---|
| `GET /missions/:missionId/packet` | `AMBULANCE_CREW` (assigned), `CLINICIAN` (authorized) | Authoritative mission-linked packet, versions, reviews, clarifications, handover readiness, and canonical `packetStage`. |
| `POST /missions/:missionId/packet/submit` | `AMBULANCE_CREW` only | Creates or versions (`v+1`) clinical packet; stamps `entrySource: 'AMBULANCE_CREW'` and `manualVitals.verified: false`; enforces idempotency key deduplication, `409 VERSION_CONFLICT`, and `409 PACKET_CLOSED`. |
| `POST /missions/:missionId/clarifications` | `CLINICIAN` only (`referral:review` \|\| `referral.review`) | Inserts `OPEN` clarification into `referral_clarifications`, updates pre-decision status to `NEEDS_CLARIFICATION`, notifies crew in-app + SSE. |
| `POST /missions/:missionId/clarifications/:clarificationId/respond` | `AMBULANCE_CREW` only | Marks clarification `ANSWERED`, appends packet version `v+1`, clears `NEEDS_CLARIFICATION` when `0` open remain, notifies clinician in-app + SSE. |
| `POST /missions/:missionId/review` | `CLINICIAN` only (`referral:review` \|\| `referral.review`) | Appends immutable `referral_review_records` row; enforces `409 VERSION_CONFLICT` and `409 PACKET_CLOSED`; **explicitly does NOT alter dispatch state or accept hospital referral**. |

## 6. Clinical Packet Lifecycle
Canonically derived from persisted backend state:  
`NO_PACKET` → `DRAFT` / `SUBMITTED` → `UNDER_REVIEW` → `CLARIFICATION_REQUESTED` → `UPDATED_BY_CREW` → `REVIEWED` → `HANDOVER_READY` → `CLOSED`.

## 7–9. Workflows & Permission Boundaries
- **Crew:** Submit field observations / optional manual vitals, view authorized clinician feedback, respond to clarifications, prepare handover checklist. **Blocked** from submitting clinician reviews (`403`) or modifying closed packets (`409`).
- **Clinician:** Access assigned/authorized packets, review structured crew entries, request clarifications, record append-only reviews. **Blocked** from submitting crew packets (`403`) and cannot alter dispatch states or auto-accept hospital referrals.
- **Unassigned crew / unrelated roles (e.g., Patient):** Rejected with `403` on packet access and mutations.

## 10–11. Mission Timeline & Real-Time Updates
- Shared events appended to `mission_events` + `mission_outbox_events` with `visibility_scope = 'CARE_TEAM'`:
  - `clinical_packet_submitted`, `clinical_packet_updated_by_crew`, `clarification_requested`, `crew_clarification_submitted`, `clinician_review_started`, `clinical_packet_reviewed`.
- Published through `missionOutboxBus` to connected **`useMissionSse`** clients on **both** dashboards with automatic polling fallback and event-ID deduplication.
- External SMS/email/push providers remain **not configured**; in-app `notification_records` are created cleanly.

## 12–13. Automated Test Results
| Check | Result |
|---|---|
| `npm run typecheck` (backend + frontend) | **PASS** |
| `npm run build` (backend + frontend) | **PASS** (`vite build` `1.91s`) |
| `npm test` (all **21** test files) | **PASS — 21/21 files · 86/86 tests** (`26.27s`) |
| `clinical-coordination.test.ts` (full 11-step closed loop + `403`/`409`/idempotency/timeline/closed-packet) | **PASS — 2/2 tests** (`308 ms`) |
| Live backend readiness (`GET /api/v1/health/ready`) | **PASS** (`READY_OK: connected`) |
| `npx playwright test --reporter=list` (E2E + `axe-core` WCAG 2.2 AA + 6 viewports) | **PASS — 7/7 tests** (`41.2s`) · `0` critical / `0` serious violations |
| Workspace load timings | `{"patient":840,"dispatcher":1145,"ambulance":1081,"hospital":1087,"clinician":1132,"admin":1103}` ms |

## 14. Visual Screenshots Verified
- `test-results/coord-crew-1440.png` (`crewOverflow1440: false`)
- `test-results/coord-crew-375.png` (`crewOverflow375: false`)
- `test-results/coord-clinician-1440.png` (`clinOverflow1440: false`)

## 15–19. Known Errors, Incomplete Features, Dependencies & Risks
| Item | Status | Reason / Dependency |
|---|---|---|
| Live bedside/ambulance vital-signs hardware streaming | Unavailable | Missing hardware integration — manual readings are accepted and explicitly tagged `MANUAL_CREW_RECORDED` (`verified: false`). |
| External SMS / email / push notification dispatch | Unavailable | Missing external provider credentials — uses in-app `notification_records` + SSE. |
| EHR / ABDM clinical history, allergy & medication ledger | Unavailable | Missing external integration / minimal coordination DB scope. |
| Diagnostic PDF / imaging attachments (PACS/LIS) | Unavailable | Missing external storage & diagnostic gateway. |
| Live road routing & GPS AVL telemetry | Unavailable | Missing routing/GPS provider credentials. |
| Pre-login `401` console probe from `/auth/me` | Known repo behavior | Existing app-wide unauthenticated session check; zero runtime errors on either dashboard. |
| Remaining risk | Low | Production pilot deployment still requires real PostgreSQL 16 + PostGIS, Redis pub/sub for multi-instance SSE, and clinical/regulatory sign-off before live patient use. |
