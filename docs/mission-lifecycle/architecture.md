# Mission Lifecycle, Live Operational Tracking & Auditable Handover

## 1. Architecture & Schema Reuse

Zero duplicate domain tables were created. Migration `0011_mission_lifecycle_and_handover.sql` (reversible via `down/0011_down.sql`) extends:
- `care_missions`: adds canonical Prompt 08 lifecycle states plus ETA provenance (`latest_eta_source`, `latest_eta_is_simulated`, `latest_eta_updated_at`), escalation state, and `destination_change_pending_referral_id`.
- `mission_events` (append-only trigger preserved): adds `previous_state`, `new_state`, and `evidence_reference`.
- `referral_handover_records`: supports the 4-stage handover workflow (`HANDOVER_IN_PROGRESS` → `ACKNOWLEDGED` → `HANDOVER_COMPLETED`) with nullable `acknowledged_by_user_id` until explicit hospital acknowledgement.

## 2. Central Transition Engine

All lifecycle mutations run server-side inside database transactions (`FOR UPDATE` row locking + `expectedVersion` optimistic concurrency + `idempotencyKey` deduplication), writing:
1. `care_missions.current_state` & `current_version_number`
2. `mission_status_history`
3. Immutable `mission_events`
4. `mission_outbox_events` (for SSE & in-app dispatch)
5. `audit_events`

## 3. Delivery & ETA Honesty

- **Live Updates**: Frontend panels use periodic authenticated polling (`30s`) while the backend also exposes the existing SSE stream (`GET /api/v1/missions/:missionId/stream`).
- **ETA Source States**: `SIMULATED_HAVERSINE_FALLBACK`, `MANUAL_CREW_UPDATE`, `VERIFIED_ROUTING_PROVIDER`, `UNAVAILABLE`. Simulated and manual updates are never labeled verified.
- **No Auto-Advancement**: Elapsed ETA never advances mission state or confirms arrival/handover.
