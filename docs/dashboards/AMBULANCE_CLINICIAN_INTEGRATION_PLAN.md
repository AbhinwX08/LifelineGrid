# LIFELINE GRID — Ambulance Crew + Clinician Integration Plan

**Phase:** Prompt 17A — Phase 1 Audit & Shared Architecture Plan  
**Core Architectural Rule:** Keep **two independent dashboards** (`/ambulance/*` and `/clinician/*`) connected through **one shared, mission-linked Clinical Coordination System** backed by existing authoritative database tables. Do **not** merge both interfaces or duplicate patient/mission/packet tables.

---

## 1. Existing Ambulance Crew Features (`/ambulance/*`)
- **Backend:** `backend/src/modules/fleet/crew.routes.ts` (`GET /api/v1/fleet/me/workspace`, `POST /api/v1/fleet/me/missions/:missionId/notes`).
- **Frontend:** `AmbulanceDashboardPage.tsx` with 7 dedicated views (`Field Home`, `Active Mission`, `Navigation`, `Patient Info`, `Communication`, `Health Kit`, `Settings`), dark navy/cyan theme, neutral body outline, honest unavailable vitals, `2D`/`List` map backdrop, canonical `Mission Timeline` + live transitions, TRUSTNET One-Tap Shift Check-In, Quick Actions, and `useMissionSse` live subscription.

## 2. Existing Clinician Features (`/clinician/*`)
- **Backend:** `backend/src/modules/clinicians/clinician.routes.ts` (`GET /api/v1/clinicians/me/overview`, `GET /api/v1/clinicians/packets`, `GET /api/v1/clinicians/packets/:referralId`, `POST .../notes`, `POST .../clarification`, `POST .../review`).
- **Frontend:** `ClinicianDashboardPage.tsx` with 11 dedicated views, `ClinicianReviewPanel.tsx` (resolving `AUDIT-ERR-01`), interactive educational SVG body-system schematic, honest unavailable vitals, `VITALIS CHECK` deterministic non-AI summary, and dual-permission handling (`AUDIT-ERR-04`).

## 3. Shared Information Currently Disconnected / Duplicated
| Concern | Current State | Integration Action |
|---|---|---|
| Crew submitting structured patient observations / manual vitals | Crew could only append plain-text `mission_notes` | Add crew-authorized packet submission endpoint writing versioned `referral_packet_versions` with `source: 'AMBULANCE_CREW'` |
| Clarification round-trip | Clinician could open `referral_clarifications`, but crew had no UI/endpoint to view & respond | Add `POST /api/v1/coordination/missions/:missionId/clarifications/:clarificationId/respond` + inline Crew response UI |
| Real-time sync between both dashboards | Clinician overview relied on 30s polling only; `clinician.routes.ts` did not emit `mission_events` / `missionOutboxBus` | Emit `mission_events`, `mission_outbox_events`, and `missionOutboxBus.publish` from shared coordination endpoints; subscribe `ClinicianDashboardPage` via `useMissionSse` |
| Shared packet status & provenance display | Independent badge helpers in each workspace | Create shared `ClinicalPacketBadge.tsx` component preserving each dashboard's distinct layout |

## 4. Existing APIs & Tables Reused (Zero New Tables / Migrations)
- **Tables:** `care_missions`, `patient_profiles`, `mission_participants`, `ambulance_assignments`, `ambulance_crews`, `crew_members`, `referral_requests`, `referral_packets`, `referral_packet_versions`, `referral_clarifications`, `referral_review_records`, `mission_notes`, `mission_events`, `mission_outbox_events`, `notification_records`, `audit_events`.
- **Services/Hooks:** `missionOutboxBus`, `useMissionSse`, `requireAuth`, `requireRoles`, `requireCsrf`, existing mission lifecycle transitions & TRUSTNET shift APIs.

## 5. New Shared Backend Module (`/api/v1/coordination`)
- `GET /api/v1/coordination/missions/:missionId/packet` — Single authoritative packet view for authorized `AMBULANCE_CREW` or `CLINICIAN`.
- `POST /api/v1/coordination/missions/:missionId/packet/submit` — `AMBULANCE_CREW` only; creates/versions packet, enforces idempotency + `409` optimistic concurrency + `409` closed-packet protection, never overwrites clinician notes/reviews.
- `POST /api/v1/coordination/missions/:missionId/clarifications` — `CLINICIAN` only (dual permission `referral:review` || `referral.review`).
- `POST /api/v1/coordination/missions/:missionId/clarifications/:clarificationId/respond` — `AMBULANCE_CREW` only; marks clarification `ANSWERED` and appends packet version `v+1`.
- `POST /api/v1/coordination/missions/:missionId/review` — `CLINICIAN` only (dual permission `referral:review` || `referral.review`); records append-only `referral_review_records` **without** altering hospital acceptance or dispatch state.

## 6. Permission Matrix & Conflict Safeguards
| Action | `AMBULANCE_CREW` (Assigned) | `CLINICIAN` (Authorized) | Other Roles / Unassigned |
|---|---|---|---|
| Read shared clinical packet | **Allow** | **Allow** | **403 / 404** |
| Submit / update clinical packet version | **Allow** (not if closed) | **403** | **403** |
| Request clarification | **403** | **Allow** | **403** |
| Respond to clarification | **Allow** | **403** | **403** |
| Submit clinical packet review | **403** | **Allow** (with review perm) | **403** |
| Modify clinician-authored notes / reviews | **403** (append-only) | **403** (append-only) | **403** |
| Auto-accept hospital referral / dispatch unit | **Blocked** | **Blocked** | **Blocked** |

## 7. Potential Conflicts Avoided
- Crew packet submission uses `status = 'PENDING'` (never `'ACCEPTED'` or `'HANDOVER_ACKNOWLEDGED'`), so hospital acceptance remains completely separate.
- Existing `clinician.routes.ts` endpoints remain intact and backward-compatible for all 84 existing tests.
- Existing 7 Ambulance Crew views remain intact; `Clinical Coordination` is added cleanly as a dedicated section without replacing any existing view.
- `ambulance_assignments` + `mission_participants` authorization ensures strict cross-mission and cross-tenant isolation.
