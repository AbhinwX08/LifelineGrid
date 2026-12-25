# Mission Event Catalog (Append-Only)

All events persist in `mission_events` (protected by `trg_mission_events_append_only`) with UTC timestamps, actor role, organization, `previous_state`, `new_state`, `reason`, `evidence_reference`, `visibility_scope`, and `idempotency_key`.

- `mission_created` (`PUBLIC_STATUS`)
- `recommendation_generated` (`INTERNAL`)
- `assignment_proposed` / `coverage_override_authorized` (`CARE_TEAM`)
- `crew_acknowledged` (`CARE_TEAM`)
- `state_*` (`CARE_TEAM`)
- `mission_escalated_alert` (`CARE_TEAM`)
- `mission_eta_updated` (`CARE_TEAM`)
- `destination_change_requested` (`CARE_TEAM`)
- `referral_sent` / `alternative_referral_sent` / `referral_accepted` / `referral_declined` / `referral_cancelled` (`CARE_TEAM`)
- `hospital_arrival_confirmed` (`CARE_TEAM`)
- `handover_initiated` / `handover_hospital_acknowledged` / `handover_completed` (`CARE_TEAM`)
