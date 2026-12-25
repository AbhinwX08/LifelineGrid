# Hospital Acceptance & Closed-Loop Referral Orchestration

## 1. Core Principle

> **Sending a referral is not the same as a hospital accepting it.**
> **Acceptance and confirmed bed/staff capacity are separate facts.**
> **Every referral has a sender, a receiving organisation, an explicit response, a responsible user, a timestamp, and an auditable mission event.**

Hospital acceptance must never delay emergency stabilization or appropriate emergency care.

## 2. Schema Reuse Strategy (Zero Duplicate Tables)

Reused existing Prompt 02/04 tables:
- `hospitals`, `hospital_departments`, `hospital_services`, `facility_capabilities`, `facility_capacity_records`, `facility_availability_observations`, `hospital_staff`
- `referral_rejection_reasons`, `referral_requests` (including existing partial unique index `uq_one_accepted_referral_per_mission`), `referral_packets`, `referral_packet_versions`, `referral_tokens` (SHA-256 hash only), `referral_recipients`, `referral_decisions`, `referral_clarifications`, `referral_expiry_records`, `referral_notifications`, `referral_handover_records`
- `notification_records`, `event_delivery_records`, `event_idempotency_records`, `mission_events`, `mission_outbox_events`, `mission_status_history`, `audit_events`

Migration `0010_referral_orchestration_extensions.sql` (reversible via `down/0010_down.sql`) adds only genuine gaps:
- Expands referral status CHECKs with `CAPACITY_UNCONFIRMED`, `CANCELLED`, `SUPERSEDED`.
- Adds operational coordination, ETA source (`is_simulated_eta`), separate `capacity_confirmation_state`, `expires_at`, `version_number`, attribution timestamps, and `arrival_status` to `referral_requests`.
- Adds `uq_one_active_pending_referral_per_hospital` to prevent duplicate active referrals to the same facility.
- Adds `idempotency_key` + unique index `uq_notifications_idempotency` on `notification_records`.

## 3. Referral Lifecycle & State Semantics

| Status | Meaning |
|---|---|
| `PENDING` | Sent by dispatcher; awaiting explicit hospital response |
| `NEEDS_CLARIFICATION` | Hospital requested additional operational details |
| `CAPACITY_UNCONFIRMED` | No current verified capacity confirmation exists |
| `ACCEPTED` | Explicitly accepted by an authorized receiving hospital user |
| `DECLINED` | Explicitly declined with a structured reason (preserved in history) |
| `CANCELLED` | Cancelled by an authorized dispatcher/admin (preserved in history) |
| `EXPIRED` | Passed expiry window without explicit acceptance (never auto-accepted) |
| `SUPERSEDED` | Explicitly replaced by a newer referral attempt |
| `HANDOVER_ACKNOWLEDGED` | Handover completed and acknowledged |

## 4. Capability Truth vs Capacity Confirmation

- **Capability Truth** (`facility_capabilities` + `trustnet_passports`): `VERIFIED_CAPABILITY` | `REPORTED_CAPABILITY` | `STALE_CAPABILITY` | `UNKNOWN_CAPABILITY`.
- **Capacity Confirmation** (`facility_capacity_records` or explicit hospital acceptance declaration): `UNCONFIRMED` | `CONFIRMED_AVAILABLE` | `CONSTRAINED` | `DIVERTING`.
- A hospital with `VERIFIED_CAPABILITY` does **not** automatically have `CONFIRMED_AVAILABLE` capacity, and accepting a referral with `UNCONFIRMED` capacity preserves that honest state.

## 5. Security, Isolation & Notifications

- Hospitals can **only** view and act on referrals addressed to their own `organization_id` / `hospital_id` (strictly enforced server-side against IDOR).
- Dispatchers and patients **cannot** accept or decline referrals on behalf of a hospital (`403`).
- `expectedVersion` + `FOR UPDATE` row locking prevents conflicting concurrent accept/decline transitions (`409`).
- Notifications reuse `notification_records` (`channel: 'IN_APP'`) with `idempotency_key` deduplication. External SMS/email/push providers are **not** connected and never falsely reported as sent.

## 6. API Contracts

- `GET /api/v1/missions/:missionId/hospitals/recommendations`
- `GET /api/v1/missions/:missionId/referrals`
- `POST /api/v1/missions/:missionId/referrals`
- `GET /api/v1/missions/:missionId/referral-timeline` (minimized safe status for `PATIENT`)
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

## 7. Known Limitations

- **Simulated ETA only**: Estimates use `SIMULATED_HAVERSINE_FALLBACK` (`isSimulatedEta: true`); no live road-network router or traffic feed is connected.
- **In-app notifications only**: External SMS, email, and push delivery integrations are not configured.
- **Authoritative PDF location**: `LifelineGrid_Aftermodel.pdf` is stored in the uploaded conversation artifacts rather than the workspace root; this implementation follows the approved Prompt 07 specification and existing codebase baseline.
- **Browser visual verification**: Chrome remote debugging (`DevToolsActivePort`) is unavailable in this environment.
