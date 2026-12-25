-- =============================================================================
-- Migration 0004: Clinicians, Versioned Referral Packets & Hashed Tokens,
--                 Audit Log, Notifications, Offline Sync & Decline Monitoring
-- Domains I, J, K (PostgreSQL 16+ compatible; also runs on embedded PGlite)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Domain I: Clinician / Referral Author
-- Supports authorship, review provenance, and non-autonomous clinical workflow.
-- -----------------------------------------------------------------------------

CREATE TABLE clinician_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  display_name TEXT NOT NULL,
  specialty_area TEXT NOT NULL,
  license_reference TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'INACTIVE')),
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE professional_credentials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinician_id UUID NOT NULL REFERENCES clinician_profiles(id) ON DELETE CASCADE,
  credential_code TEXT NOT NULL,
  issuing_body TEXT NOT NULL,
  verification_state TEXT NOT NULL CHECK (
    verification_state IN ('VERIFIED_CURRENT', 'REPORTED', 'STALE', 'UNKNOWN', 'SUSPENDED_OUT_OF_SERVICE')
  ),
  issued_at DATE NOT NULL,
  expires_at DATE
);

CREATE TABLE clinical_authorizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinician_id UUID NOT NULL REFERENCES clinician_profiles(id) ON DELETE CASCADE,
  scope_code TEXT NOT NULL CHECK (
    scope_code IN ('AUTHOR_REFERRAL_PACKET', 'REVIEW_REFERRAL_PACKET', 'SIGN_HANDOVER_SUMMARY')
  ),
  granted_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  valid_from TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  valid_until TIMESTAMPTZ
);

-- -----------------------------------------------------------------------------
-- Domain J: Referral Token & Hospital Acceptance Engine
-- Versioned packets, hashed opaque secrets (never plaintext), explicit decisions.
-- -----------------------------------------------------------------------------

CREATE TABLE referral_rejection_reasons (
  code TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('CAPACITY', 'CAPABILITY', 'EQUIPMENT', 'STAFFING', 'DIVERSION', 'OTHER')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE referral_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  care_mission_id UUID NOT NULL REFERENCES care_missions(id) ON DELETE RESTRICT,
  sending_organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  created_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  required_capability_code TEXT NOT NULL,
  clinical_priority_basis TEXT NOT NULL,
  affordability_note TEXT,
  attempt_sequence INTEGER NOT NULL CHECK (attempt_sequence >= 1),
  status TEXT NOT NULL CHECK (
    status IN (
      'DRAFT',
      'SUBMITTED',
      'PENDING',
      'NEEDS_CLARIFICATION',
      'ACCEPTED',
      'DECLINED',
      'EXPIRED',
      'WITHDRAWN',
      'HANDOVER_ACKNOWLEDGED'
    )
  ),
  current_packet_version INTEGER NOT NULL DEFAULT 1 CHECK (current_packet_version >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (care_mission_id, attempt_sequence)
);

-- Enforce at most one ACCEPTED / HANDOVER_ACKNOWLEDGED referral per Care Mission
CREATE UNIQUE INDEX uq_one_accepted_referral_per_mission
  ON referral_requests (care_mission_id)
  WHERE status IN ('ACCEPTED', 'HANDOVER_ACKNOWLEDGED');

CREATE TABLE referral_packets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  referral_request_id UUID NOT NULL UNIQUE REFERENCES referral_requests(id) ON DELETE CASCADE,
  care_mission_id UUID NOT NULL REFERENCES care_missions(id) ON DELETE RESTRICT,
  latest_version_number INTEGER NOT NULL DEFAULT 1 CHECK (latest_version_number >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE referral_packet_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  referral_packet_id UUID NOT NULL REFERENCES referral_packets(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL CHECK (version_number >= 1),
  information_provenance TEXT NOT NULL CHECK (
    information_provenance IN ('CLINICIAN_ENTERED', 'AUTHORIZED_SOURCE', 'SYSTEM_GENERATED', 'AWAITING_REVIEW')
  ),
  authored_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  summary_payload JSONB NOT NULL,
  change_reason TEXT NOT NULL,
  requires_reacknowledgement BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (referral_packet_id, version_number)
);

CREATE TABLE referral_authorship_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  referral_packet_version_id UUID NOT NULL REFERENCES referral_packet_versions(id) ON DELETE CASCADE,
  clinician_id UUID NOT NULL REFERENCES clinician_profiles(id) ON DELETE RESTRICT,
  authorship_role TEXT NOT NULL CHECK (authorship_role IN ('PRIMARY_AUTHOR', 'CO_AUTHOR', 'APPROVER')),
  signed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE referral_review_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  referral_packet_version_id UUID NOT NULL REFERENCES referral_packet_versions(id) ON DELETE CASCADE,
  reviewer_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  review_outcome TEXT NOT NULL CHECK (review_outcome IN ('APPROVED', 'NEEDS_REVISION', 'AWAITING_REVIEW')),
  review_note TEXT,
  reviewed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Secure Referral Token — stores ONLY SHA-256 hash of random secret (never plaintext!)
CREATE TABLE referral_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  public_reference TEXT NOT NULL UNIQUE,
  token_hash TEXT NOT NULL UNIQUE,
  hash_algorithm TEXT NOT NULL DEFAULT 'SHA-256' CHECK (hash_algorithm = 'SHA-256'),
  referral_request_id UUID NOT NULL REFERENCES referral_requests(id) ON DELETE RESTRICT,
  care_mission_id UUID NOT NULL REFERENCES care_missions(id) ON DELETE RESTRICT,
  sending_organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  receiving_hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
  version_number INTEGER NOT NULL CHECK (version_number >= 1),
  token_state TEXT NOT NULL CHECK (
    token_state IN ('DRAFT', 'SUBMITTED', 'PENDING', 'NEEDS_CLARIFICATION', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'WITHDRAWN', 'HANDOVER_ACKNOWLEDGED')
  ),
  access_policy_scope JSONB NOT NULL DEFAULT '{"view":"REFERRAL_SCOPED"}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TIMESTAMPTZ NOT NULL,
  CHECK (expires_at > created_at)
);
CREATE INDEX idx_referral_tokens_mission ON referral_tokens (care_mission_id);
CREATE INDEX idx_referral_tokens_hospital ON referral_tokens (receiving_hospital_id, token_state);

CREATE TABLE referral_recipients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  referral_request_id UUID NOT NULL REFERENCES referral_requests(id) ON DELETE CASCADE,
  referral_token_id UUID NOT NULL REFERENCES referral_tokens(id) ON DELETE RESTRICT,
  hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
  department_id UUID REFERENCES hospital_departments(id) ON DELETE SET NULL,
  priority_rank INTEGER NOT NULL CHECK (priority_rank >= 1),
  suitability_rationale TEXT NOT NULL,
  affordability_secondary_note TEXT,
  recipient_status TEXT NOT NULL CHECK (
    recipient_status IN ('DRAFT', 'SUBMITTED', 'PENDING', 'NEEDS_CLARIFICATION', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'WITHDRAWN', 'HANDOVER_ACKNOWLEDGED')
  ),
  sent_at TIMESTAMPTZ,
  responded_at TIMESTAMPTZ,
  UNIQUE (referral_request_id, hospital_id)
);

CREATE TABLE referral_decisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  referral_request_id UUID NOT NULL REFERENCES referral_requests(id) ON DELETE RESTRICT,
  referral_token_id UUID NOT NULL REFERENCES referral_tokens(id) ON DELETE RESTRICT,
  hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
  decided_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  acknowledged_version_number INTEGER NOT NULL CHECK (acknowledged_version_number >= 1),
  decision TEXT NOT NULL CHECK (decision IN ('ACCEPTED', 'DECLINED', 'NEEDS_CLARIFICATION')),
  decline_reason_code TEXT REFERENCES referral_rejection_reasons(code),
  reason_detail TEXT,
  conditions_note TEXT,
  decided_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (decision <> 'DECLINED' OR decline_reason_code IS NOT NULL)
);
CREATE INDEX idx_referral_decisions_req ON referral_decisions (referral_request_id, decided_at ASC);

CREATE TABLE referral_clarifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  referral_request_id UUID NOT NULL REFERENCES referral_requests(id) ON DELETE CASCADE,
  requested_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  question TEXT NOT NULL,
  response_text TEXT,
  responded_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'ANSWERED', 'WITHDRAWN')),
  requested_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  responded_at TIMESTAMPTZ
);

CREATE TABLE referral_expiry_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  referral_token_id UUID NOT NULL REFERENCES referral_tokens(id) ON DELETE CASCADE,
  expired_at TIMESTAMPTZ NOT NULL,
  previous_state TEXT NOT NULL,
  timeout_policy_minutes INTEGER NOT NULL CHECK (timeout_policy_minutes > 0),
  resolution_note TEXT
);

CREATE TABLE referral_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  referral_request_id UUID NOT NULL REFERENCES referral_requests(id) ON DELETE CASCADE,
  recipient_organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  event_kind TEXT NOT NULL,
  message TEXT NOT NULL,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE referral_handover_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  care_mission_id UUID NOT NULL REFERENCES care_missions(id) ON DELETE RESTRICT,
  referral_request_id UUID REFERENCES referral_requests(id) ON DELETE RESTRICT,
  referral_token_id UUID REFERENCES referral_tokens(id) ON DELETE RESTRICT,
  receiving_hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
  acknowledged_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  handed_over_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  handover_status TEXT NOT NULL CHECK (handover_status IN ('ACKNOWLEDGED', 'EXCEPTION_HANDOVER')),
  exception_reason TEXT,
  handover_notes TEXT,
  handed_over_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (
    (handover_status = 'ACKNOWLEDGED' AND referral_request_id IS NOT NULL AND referral_token_id IS NOT NULL)
    OR (handover_status = 'EXCEPTION_HANDOVER' AND exception_reason IS NOT NULL AND length(trim(exception_reason)) > 0)
  )
);

-- -----------------------------------------------------------------------------
-- Domain K: Audit Events, Notifications, Offline Sync & Decline Pattern Monitor
-- -----------------------------------------------------------------------------

CREATE TABLE audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  actor_role TEXT,
  organization_id UUID REFERENCES organizations(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  previous_state_ref JSONB,
  new_state_ref JSONB,
  reason TEXT,
  source TEXT NOT NULL DEFAULT 'API',
  event_timestamp TIMESTAMPTZ NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_audit_events_tenant_time ON audit_events (tenant_id, event_timestamp DESC);
CREATE INDEX idx_audit_events_entity ON audit_events (entity_type, entity_id);

CREATE TRIGGER trg_audit_events_append_only
BEFORE UPDATE OR DELETE ON audit_events
FOR EACH ROW EXECUTE FUNCTION prevent_mutation_append_only();

CREATE TABLE notification_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  recipient_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  care_mission_id UUID REFERENCES care_missions(id) ON DELETE SET NULL,
  channel TEXT NOT NULL CHECK (channel IN ('IN_APP', 'SMS_SIMULATED', 'PUSH_SIMULATED', 'EMAIL_SIMULATED')),
  event_type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_notifications_recipient ON notification_records (recipient_user_id, is_read, created_at DESC);

CREATE TABLE notification_preferences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  in_app_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  sms_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  email_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  preferred_language TEXT NOT NULL DEFAULT 'en',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE event_delivery_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_id UUID NOT NULL REFERENCES notification_records(id) ON DELETE CASCADE,
  delivery_channel TEXT NOT NULL,
  delivery_status TEXT NOT NULL CHECK (delivery_status IN ('QUEUED', 'SENT', 'DELIVERED', 'FAILED')),
  attempt_count INTEGER NOT NULL DEFAULT 1 CHECK (attempt_count >= 1),
  last_error TEXT,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE event_idempotency_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  idempotency_key TEXT NOT NULL,
  event_scope TEXT NOT NULL,
  original_event_id TEXT,
  result_entity_type TEXT,
  result_entity_id TEXT,
  first_received_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (tenant_id, idempotency_key)
);

CREATE TABLE offline_sync_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  submitted_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  ambulance_id UUID REFERENCES ambulances(id) ON DELETE SET NULL,
  device_reference TEXT NOT NULL,
  batch_status TEXT NOT NULL CHECK (batch_status IN ('RECEIVED', 'PROCESSED', 'PARTIAL_CONFLICT', 'FAILED')),
  events_submitted INTEGER NOT NULL DEFAULT 0 CHECK (events_submitted >= 0),
  events_applied INTEGER NOT NULL DEFAULT 0 CHECK (events_applied >= 0),
  events_deduplicated INTEGER NOT NULL DEFAULT 0 CHECK (events_deduplicated >= 0),
  events_conflicted INTEGER NOT NULL DEFAULT 0 CHECK (events_conflicted >= 0),
  received_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE offline_sync_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL REFERENCES offline_sync_batches(id) ON DELETE CASCADE,
  care_mission_id UUID REFERENCES care_missions(id) ON DELETE SET NULL,
  client_event_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL,
  event_occurred_at TIMESTAMPTZ NOT NULL,
  server_received_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  sync_state TEXT NOT NULL CHECK (sync_state IN ('APPLIED', 'DEDUPLICATED', 'CONFLICT', 'REJECTED')),
  UNIQUE (batch_id, client_event_id)
);
CREATE INDEX idx_offline_sync_idempotency ON offline_sync_events (idempotency_key);

CREATE TABLE synchronization_conflicts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  offline_sync_event_id UUID NOT NULL REFERENCES offline_sync_events(id) ON DELETE CASCADE,
  care_mission_id UUID REFERENCES care_missions(id) ON DELETE SET NULL,
  conflict_type TEXT NOT NULL CHECK (
    conflict_type IN ('STALE_STATE_TRANSITION', 'DUPLICATE_EXCLUSIVE_ACTION', 'OUT_OF_ORDER_TIMESTAMP', 'PERMISSION_CHANGED')
  ),
  server_state_snapshot JSONB NOT NULL,
  client_payload_snapshot JSONB NOT NULL,
  resolution_status TEXT NOT NULL DEFAULT 'PENDING_HUMAN_REVIEW' CHECK (
    resolution_status IN ('PENDING_HUMAN_REVIEW', 'RESOLVED_ACCEPTED', 'RESOLVED_DISCARDED')
  ),
  resolved_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  resolution_note TEXT,
  detected_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at TIMESTAMPTZ
);

-- Decline Pattern Monitoring (Triggers review flag — NEVER automatic permanent suspension)
CREATE TABLE provider_decline_policy_thresholds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  policy_name TEXT NOT NULL,
  window_hours INTEGER NOT NULL CHECK (window_hours > 0),
  review_threshold_declines INTEGER NOT NULL CHECK (review_threshold_declines >= 1),
  auto_suspend_allowed BOOLEAN NOT NULL DEFAULT FALSE CHECK (auto_suspend_allowed = FALSE),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (tenant_id, policy_name)
);

CREATE TABLE provider_decline_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  operator_id UUID NOT NULL REFERENCES ambulance_operators(id) ON DELETE CASCADE,
  threshold_id UUID NOT NULL REFERENCES provider_decline_policy_thresholds(id) ON DELETE RESTRICT,
  window_start TIMESTAMPTZ NOT NULL,
  window_end TIMESTAMPTZ NOT NULL,
  decline_count INTEGER NOT NULL CHECK (decline_count >= 0),
  reason_code_breakdown JSONB NOT NULL,
  operator_acknowledgement_status TEXT NOT NULL CHECK (
    operator_acknowledgement_status IN ('PENDING', 'ACKNOWLEDGED', 'EXPLANATION_SUBMITTED')
  ),
  admin_review_state TEXT NOT NULL CHECK (
    admin_review_state IN ('FLAGGED_FOR_REVIEW', 'IN_REVIEW', 'CLEARED', 'ACTION_TAKEN_UNDER_POLICY')
  ),
  reviewed_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  review_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
