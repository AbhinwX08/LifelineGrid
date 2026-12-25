# LIFELINE GRID — Prompt 07 Implementation Report
## Hospital Acceptance & Closed-Loop Referral Orchestration

**Status:** COMPLETE & VERIFIED (STOPPED before Prompt 08)
**Date:** 2026-12-25

---

## 1. Pre-Implementation Schema Reuse & Gap Analysis

- **Authoritative PDF Note:** `LifelineGrid_Aftermodel.pdf` is stored as a conversation upload artifact (not inside the workspace root directory). This implementation follows the approved Prompt 07 specification and the existing codebase baseline without inventing requirements attributed to the PDF.
- **Reused Existing Tables (Zero Duplicate Tables):**
  - Facilities: `hospitals`, `hospital_departments`, `hospital_services`, `facility_capabilities`, `facility_capacity_records`, `facility_availability_observations`, `hospital_staff`
  - Referrals: `referral_rejection_reasons`, `referral_requests` (preserving `uq_one_accepted_referral_per_mission`), `referral_packets`, `referral_packet_versions`, `referral_tokens` (SHA-256 hash only), `referral_recipients`, `referral_decisions`, `referral_clarifications`, `referral_expiry_records`, `referral_notifications`, `referral_handover_records`
  - Events & Notifications: `notification_records`, `event_delivery_records`, `event_idempotency_records`, `mission_events`, `mission_outbox_events`, `mission_status_history`, `audit_events`
- **Minimal Gaps Added by Migration `0010_referral_orchestration_extensions.sql` (reversible via `down/0010_down.sql`):**
  - Expanded status CHECKs on `referral_requests`, `referral_tokens`, and `referral_recipients` with `CAPACITY_UNCONFIRMED`, `CANCELLED`, and `SUPERSEDED`.
  - Added operational columns to `referral_requests`: `receiving_hospital_id`, `assigned_ambulance_id`, `incident_category_code`, `required_setup_tags`, `eta_min_seconds`, `eta_max_seconds`, `eta_source`, `is_simulated_eta`, `eta_updated_at`, `capacity_confirmation_state`, `capacity_confirmation_source`, `capacity_confirmed_at`, `expires_at`, `version_number`, `accepted_by_user_id`, `accepted_at`, `receiving_instructions`, `declined_by_user_id`, `declined_at`, `decline_reason_code`, `decline_explanation`, `cancelled_by_user_id`, `cancelled_at`, `cancellation_reason`, `superseded_by_referral_id`, `arrival_status`, `arrived_at`.
  - Added partial unique index `uq_one_active_pending_referral_per_hospital` to prevent duplicate active referrals to the same hospital on one mission.
  - Added `idempotency_key` + `uq_notifications_idempotency` on `notification_records`.

---

## 2. Addressing Pre-Prompt 07 Conditions

1. **Configurable Seed Clock (`DEMO_CLOCK_MODE=now`):** Updated `backend/src/db/seed-ids.ts` so `SIM_CLOCK` honors `SIMULATION_CLOCK_ISO` (explicit pin), `DEMO_CLOCK_MODE=now` (current UTC rounded to the minute for fresh live demo windows), or defaults to `'2026-12-24T10:00:00.000Z'` for reproducible tests. **No TRUSTNET expiry rules were weakened.**
2. **Visible `SIMULATED ETA` Labels:** Preserved `SIMULATED_HAVERSINE_FALLBACK` (`isSimulatedEta: true`) and visible `SIMULATED ETA` badges across both Dispatcher and Hospital referral panels and API payloads.
3. **Browser Visual Verification Disclosure:** Chrome remote debugging (`DevToolsActivePort`) remains unavailable in this environment. Both `RecommendationPanel`, `DispatcherReferralPanel`, and `HospitalIncomingReferralsPanel` are verified via strict TypeScript checking and Vite production build only — no browser screenshot/interaction check is claimed.

---

## 3. Core Capabilities Implemented

- **Hospital Capability vs Capacity Matching (`hospital-matching.service.ts`):** Separates `capabilityTruthState` (`VERIFIED_CAPABILITY` | `REPORTED_CAPABILITY` | `STALE_CAPABILITY` | `UNKNOWN_CAPABILITY`) from time-sensitive `capacityConfirmationState` (`UNCONFIRMED` | `CONFIRMED_AVAILABLE` | `CONSTRAINED` | `DIVERTING`). Never auto-selects a receiving hospital.
- **Closed-Loop Referral Orchestrator (`referral.service.ts`):**
  - Transactional referral creation (always `PENDING`, hashed opaque token, idempotency key support, blocks duplicate active referrals and silent replacement of `ACCEPTED` referrals).
  - Explicit hospital **Accept** (strictly `HOSPITAL` role bound to `receiving_hospital_id`; `FOR UPDATE` row lock + `expectedVersion` optimistic concurrency; preserves separate capacity confirmation state).
  - Explicit hospital **Decline** (structured reason code; requires explanation for `OTHER`; preserves original referral forever; never auto-creates a second referral).
  - **Clarification** workflow (`request-clarification` → `NEEDS_CLARIFICATION`; `respond-clarification` returns to `PENDING` — never auto-accepts).
  - **Cancel**, **Expire** (`sweepExpiredReferrals`), **ETA Update**, and explicit **Arrival Status** transitions (`EN_ROUTE`, `ETA_UPDATED`, `ARRIVED`, `HANDOVER_INITIATED`, `HANDOVER_COMPLETED`).
  - **Patient-Minimized Referral Timeline:** `PATIENT` accounts see safe status summaries only without internal hospital comments or staff details.
- **Idempotent In-App Notifications (`referral-notification.service.ts`):** Reuses `notification_records`, `event_delivery_records`, and `referral_notifications` with `channel: 'IN_APP'` and `idempotency_key` deduplication. Never claims external SMS/email/push delivery.
- **Additive Structured Rejection Codes (`seed-core.ts`):** Added `SERVICE_NOT_AVAILABLE`, `CAPABILITY_NOT_VERIFIED`, `CAPACITY_NOT_CONFIRMED`, `REFERRAL_INFORMATION_INCOMPLETE`, `OPERATIONAL_CONSTRAINT`, `WRONG_DESTINATION`, and `OTHER` (`ON CONFLICT DO NOTHING`).
- **Functional UI Panels (Existing Design System):**
  - `DispatcherReferralPanel.tsx` (wired into `DISPATCHER` workspace) — mission selector, capability shortlist, send referral, referral history, clarification reply, cancel, honest truth badges, non-delay stabilization disclaimer.
  - `HospitalIncomingReferralsPanel.tsx` (wired into `HOSPITAL` workspace) — isolated facility queue, status filter + sort, explicit accept (with separate capacity selector), structured decline, clarification request, arrival coordination controls.

---

## 4. API Endpoints Added

- `GET /api/v1/missions/:missionId/hospitals/recommendations`
- `GET /api/v1/missions/:missionId/referrals`
- `POST /api/v1/missions/:missionId/referrals`
- `GET /api/v1/missions/:missionId/referral-timeline`
- `GET /api/v1/hospitals/:hospitalId/incoming-referrals`
- `GET /api/v1/referrals/meta/my-hospital`
- `GET /api/v1/referrals/notifications/me`
- `GET /api/v1/referrals/:referralId`
- `POST /api/v1/referrals/:referralId/accept`
- `POST /api/v1/referrals/:referralId/decline`
- `POST /api/v1/referrals/:referralId/request-clarification`
- `POST /api/v1/referrals/:referralId/respond-clarification`
- `POST /api/v1/referrals/:referralId/cancel`
- `POST /api/v1/referrals/:referralId/eta`
- `POST /api/v1/referrals/:referralId/arrival-status`

---

## 5. Files Created or Modified

**Created:**
- `database/migrations/0010_referral_orchestration_extensions.sql`
- `database/migrations/down/0010_down.sql`
- `backend/src/modules/referrals/referral.types.ts`
- `backend/src/modules/referrals/referral-notification.service.ts`
- `backend/src/modules/referrals/hospital-matching.service.ts`
- `backend/src/modules/referrals/referral.service.ts`
- `backend/src/modules/referrals/referral.routes.ts`
- `backend/tests/referrals.test.ts`
- `frontend/src/services/referrals.service.ts`
- `frontend/src/components/referrals/ReferralStatusBadge.tsx`
- `frontend/src/components/referrals/DispatcherReferralPanel.tsx`
- `frontend/src/components/referrals/HospitalIncomingReferralsPanel.tsx`
- `docs/hospital-referrals/architecture.md`
- `docs/audits/PROMPT_07_IMPLEMENTATION_REPORT.md`

**Modified:**
- `backend/src/db/seed-ids.ts` (configurable `DEMO_CLOCK_MODE=now` / `SIMULATION_CLOCK_ISO`)
- `backend/src/db/seed-core.ts` (added Prompt 07 structured rejection codes)
- `backend/src/db/seed-trustnet-and-scenarios.ts` (populated new columns on Scenario 2 seeded referrals)
- `backend/src/routes/v1.ts` (mounted referral & hospital routers before `/missions`)
- `backend/src/modules/index.ts` (marked `referrals` as `'implemented'`, `plannedPrompt: 'Prompt 07'`)
- `backend/vitest.config.ts` (set `hookTimeout: 30000` and `poolOptions.forks.maxForks: 4` for stable parallel WASM PGlite tests)
- `frontend/src/pages/WorkspaceShellPage.tsx` (wired `DispatcherReferralPanel` and `HospitalIncomingReferralsPanel`)

---

## 6. Verification Results (Actual Runs)

| Command | Result | Details |
|---|---|---|
| `npm run db:reset` | PASS | Reset + applied `0001`–`0004`, `0006`–`0010` + idempotent synthetic seed (`0000`/`0005` skipped on PGlite) |
| `DEMO_CLOCK_MODE=now npm run db:reset` | PASS | Verified relative demo-clock seeding runs cleanly against current UTC time |
| `npm run typecheck` | PASS | Backend (`tsc --noEmit`) & Frontend (`tsc -b --noEmit`) exited `0` |
| `npm test` | PASS | **9/9 test files, 48/48 tests passed** in `9.93s` (`referrals` 3 covering Scenarios 1–10, `allocation` 5, `trustnet` 6, `missions` 5, `auth` 6, `health` 3, `security` 6, `prompt-06a` 4, `database` 10; 0 failed, 0 skipped) |
| `npm run build` | PASS | Backend compiled (`tsc -p tsconfig.build.json`); Frontend built in `1.25s` (`dist/index.html` `0.97 kB`, `index-k6062wRB.css` `26.56 kB`, `index-DKqPKgbM.js` `382.73 kB` / gzip `108.84 kB`) |

---

## 7. Known Limitations

- **Simulated ETA only:** No live OSRM/Valhalla road router or live traffic feed is connected yet (`SIMULATED_HAVERSINE_FALLBACK`, `isSimulatedEta: true`).
- **In-app notifications only:** External SMS/email/push integrations are not configured.
- **No browser screenshot test:** Chrome remote debugging (`DevToolsActivePort`) is unavailable in this environment.
- **Non-delayed care rule:** Referral state never blocks emergency stabilization; clinical diagnosis remains outside platform scope.

---

## 8. Next Step Gate

Prompt 07 is complete and verified. **Stopped before Prompt 08** awaiting user approval.
