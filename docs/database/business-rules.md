# Lifeline Grid — Business Rules & Invariants

Database-level constraints and application-level checks implemented across Migrations `0001`–`0006`:

1. **Exclusive Active Ambulance Assignments** (`uq_one_active_assignment_per_mission`, `uq_one_active_assignment_per_ambulance`): One mission and one ambulance cannot hold two concurrent active exclusive assignments.
2. **Human Dispatcher Authority**: `ambulance_assignments.decided_by_user_id` is `NOT NULL` — recommendations never auto-dispatch.
3. **Mandatory Override & Decline Reasons**: `CHECK` constraints enforce `override_reason` when `is_override = TRUE`, and `decline_reason_code` on both assignment declines and referral declines.
4. **One Accepted Referral Per Mission**: Partial unique index `uq_one_accepted_referral_per_mission` prevents dual accepted destinations while preserving prior declined attempts in history.
5. **Hashed Referral Tokens**: `referral_tokens.token_hash` stores only SHA-256 hex digests; expiry enforced via `CHECK (expires_at > created_at)`.
6. **Append-Only History**: Triggers (`prevent_mutation_append_only`) prohibit `UPDATE` and `DELETE` on `mission_events` and `audit_events`.
7. **Capacity Bounds**: `CHECK (available_beds >= 0 AND available_beds <= total_beds)` separates time-sensitive capacity from static `facility_capabilities`.
8. **Rural Location Support**: `incident_location_records` permits `NULL` coordinates with explicit `location_confidence = 'NONE'` and `location_source = 'LANDMARK_ONLY'`.
9. **Mission Closure Evidence**: `mission_closures` requires `closure_evidence_ref` or `authorized_exception_reason`.
10. **Non-Automated Decline Reviews**: `provider_decline_policy_thresholds.auto_suspend_allowed` is constrained to `FALSE`.
11. **Idempotency**: `event_idempotency_records` enforces `UNIQUE (tenant_id, idempotency_key)`.
