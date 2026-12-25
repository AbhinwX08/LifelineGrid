-- =============================================================================
-- Migration 0002: TRUSTNET Resource Verification & Care Mission Core
-- Domains D & E (PostgreSQL 16+ compatible; also runs on embedded PGlite)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Domain D: TRUSTNET Resource Verification
-- Freshness policies are configured separately per evidence type.
-- -----------------------------------------------------------------------------

CREATE TABLE evidence_types (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE CHECK (
    code IN (
      'CREW_DUTY',
      'EQUIPMENT_CHECKLIST',
      'VEHICLE_READINESS',
      'VEHICLE_DOCUMENT',
      'HOSPITAL_CAPABILITY',
      'FACILITY_AVAILABILITY'
    )
  ),
  display_name TEXT NOT NULL,
  resource_domain TEXT NOT NULL CHECK (resource_domain IN ('AMBULANCE', 'CREW', 'OPERATOR', 'HOSPITAL', 'FACILITY')),
  description TEXT NOT NULL
);

CREATE TABLE verification_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  source_name TEXT NOT NULL,
  source_kind TEXT NOT NULL CHECK (
    source_kind IN ('CREW_APP', 'OPERATOR_PORTAL', 'HOSPITAL_PORTAL', 'INSPECTOR', 'ADMIN_REVIEW', 'DOCUMENT_REGISTRY', 'SIMULATION')
  ),
  trust_tier TEXT NOT NULL CHECK (trust_tier IN ('PRIMARY', 'SECONDARY', 'SELF_REPORTED')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE verification_policies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  evidence_type_id UUID NOT NULL REFERENCES evidence_types(id) ON DELETE RESTRICT,
  policy_name TEXT NOT NULL,
  max_verified_age_minutes INTEGER NOT NULL CHECK (max_verified_age_minutes > 0),
  stale_after_minutes INTEGER NOT NULL CHECK (stale_after_minutes >= max_verified_age_minutes),
  hard_block_if_expired BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  effective_from TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (tenant_id, evidence_type_id, policy_name)
);

CREATE TABLE resource_evidence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  resource_kind TEXT NOT NULL CHECK (resource_kind IN ('AMBULANCE', 'CREW', 'HOSPITAL', 'FACILITY_DEPARTMENT')),
  resource_id UUID NOT NULL,
  evidence_type_id UUID NOT NULL REFERENCES evidence_types(id) ON DELETE RESTRICT,
  verification_source_id UUID NOT NULL REFERENCES verification_sources(id) ON DELETE RESTRICT,
  policy_id UUID NOT NULL REFERENCES verification_policies(id) ON DELETE RESTRICT,
  assertion_summary TEXT NOT NULL,
  evidence_payload JSONB NOT NULL DEFAULT '{}'::JSONB,
  verified_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  verification_state TEXT NOT NULL CHECK (
    verification_state IN ('VERIFIED_CURRENT', 'REPORTED', 'STALE', 'UNKNOWN', 'SUSPENDED_OUT_OF_SERVICE')
  ),
  verified_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  review_due_at TIMESTAMPTZ,
  audit_reference TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_resource_evidence_lookup ON resource_evidence (resource_kind, resource_id, evidence_type_id, expires_at DESC);
CREATE INDEX idx_resource_evidence_tenant_state ON resource_evidence (tenant_id, verification_state);

CREATE TABLE verification_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  evidence_id UUID NOT NULL REFERENCES resource_evidence(id) ON DELETE CASCADE,
  verifier_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  source_id UUID NOT NULL REFERENCES verification_sources(id) ON DELETE RESTRICT,
  previous_state TEXT,
  resulting_state TEXT NOT NULL CHECK (
    resulting_state IN ('VERIFIED_CURRENT', 'REPORTED', 'STALE', 'UNKNOWN', 'SUSPENDED_OUT_OF_SERVICE')
  ),
  verification_notes TEXT,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_verification_records_evidence ON verification_records (evidence_id, recorded_at DESC);

CREATE TABLE evidence_expiry_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  evidence_id UUID NOT NULL REFERENCES resource_evidence(id) ON DELETE CASCADE,
  policy_id UUID NOT NULL REFERENCES verification_policies(id) ON DELETE RESTRICT,
  expired_at TIMESTAMPTZ NOT NULL,
  detected_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  previous_state TEXT NOT NULL,
  new_state TEXT NOT NULL CHECK (new_state IN ('STALE', 'UNKNOWN', 'SUSPENDED_OUT_OF_SERVICE')),
  resolution_status TEXT NOT NULL DEFAULT 'OPEN' CHECK (resolution_status IN ('OPEN', 'RENEWED', 'WAIVED_BY_ADMIN'))
);

CREATE TABLE resource_state_history (
  id BIGSERIAL PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  resource_kind TEXT NOT NULL CHECK (resource_kind IN ('AMBULANCE', 'CREW', 'HOSPITAL', 'FACILITY_DEPARTMENT')),
  resource_id UUID NOT NULL,
  previous_state TEXT,
  new_state TEXT NOT NULL CHECK (
    new_state IN ('VERIFIED_CURRENT', 'REPORTED', 'STALE', 'UNKNOWN', 'SUSPENDED_OUT_OF_SERVICE')
  ),
  trigger_evidence_id UUID REFERENCES resource_evidence(id) ON DELETE SET NULL,
  reason TEXT NOT NULL,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_resource_state_history_lookup ON resource_state_history (resource_kind, resource_id, changed_at DESC);

-- -----------------------------------------------------------------------------
-- Domain E: Care Mission (Central Coordination Entity)
-- All attempts, assignments, routes, referrals, and handovers attach here.
-- -----------------------------------------------------------------------------

CREATE TABLE care_missions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  mission_code TEXT NOT NULL UNIQUE,
  emergency_request_id UUID NOT NULL UNIQUE REFERENCES emergency_requests(id) ON DELETE RESTRICT,
  patient_profile_id UUID REFERENCES patient_profiles(id) ON DELETE SET NULL,
  location_record_id UUID NOT NULL REFERENCES incident_location_records(id) ON DELETE RESTRICT,
  service_zone_id UUID NOT NULL REFERENCES ambulance_service_zones(id) ON DELETE RESTRICT,
  source TEXT NOT NULL CHECK (
    source IN ('PATIENT_PORTAL', 'CALL_CENTER', 'CLINICIAN_TRANSFER', 'OFFLINE_RELAY', 'SIMULATION')
  ),
  jurisdiction_code TEXT NOT NULL,
  current_state TEXT NOT NULL CHECK (
    current_state IN (
      'CREATED',
      'ASSESSING',
      'RECOMMENDATION_READY',
      'ASSIGNED',
      'CREW_ACKNOWLEDGED',
      'EN_ROUTE_TO_PICKUP',
      'PATIENT_PICKED_UP',
      'REFERRAL_PENDING',
      'DESTINATION_ACCEPTED',
      'TRANSPORTING',
      'AT_RECEIVING_FACILITY',
      'HANDOVER_COMPLETE',
      'ESCALATED_NO_ELIGIBLE_RESOURCE',
      'CLOSED',
      'CANCELLED'
    )
  ),
  created_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  responsible_dispatcher_id UUID REFERENCES users(id) ON DELETE SET NULL,
  current_version_number INTEGER NOT NULL DEFAULT 1 CHECK (current_version_number >= 1),
  data_origin TEXT NOT NULL DEFAULT 'simulation' CHECK (data_origin IN ('simulation', 'live')),
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_care_missions_tenant_state ON care_missions (tenant_id, current_state, created_at DESC);
CREATE INDEX idx_care_missions_dispatcher ON care_missions (responsible_dispatcher_id);
CREATE INDEX idx_care_missions_patient ON care_missions (patient_profile_id);

CREATE TABLE mission_participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  care_mission_id UUID NOT NULL REFERENCES care_missions(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  participant_role TEXT NOT NULL CHECK (
    participant_role IN ('CALLER', 'PATIENT', 'DISPATCHER', 'AMBULANCE_OPERATOR', 'AMBULANCE_CREW', 'HOSPITAL', 'CLINICIAN', 'ADMIN_OBSERVER')
  ),
  access_scope TEXT NOT NULL CHECK (
    access_scope IN ('PATIENT_LIMITED', 'DISPATCH_FULL', 'ASSIGNED_CREW', 'REFERRAL_SCOPED', 'CLINICAL_AUTHOR', 'ADMIN_OVERSIGHT')
  ),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  left_at TIMESTAMPTZ
);
CREATE INDEX idx_mission_participants_mission ON mission_participants (care_mission_id);
CREATE INDEX idx_mission_participants_org ON mission_participants (organization_id);

CREATE TABLE mission_status_history (
  id BIGSERIAL PRIMARY KEY,
  care_mission_id UUID NOT NULL REFERENCES care_missions(id) ON DELETE CASCADE,
  previous_state TEXT,
  new_state TEXT NOT NULL,
  changed_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  reason TEXT,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_mission_status_history_mission ON mission_status_history (care_mission_id, changed_at ASC);

CREATE TABLE mission_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  care_mission_id UUID NOT NULL REFERENCES care_missions(id) ON DELETE RESTRICT,
  event_type TEXT NOT NULL,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  actor_role TEXT,
  organization_id UUID REFERENCES organizations(id) ON DELETE SET NULL,
  payload JSONB NOT NULL DEFAULT '{}'::JSONB,
  source TEXT NOT NULL DEFAULT 'API',
  idempotency_key TEXT,
  event_occurred_at TIMESTAMPTZ NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  is_offline_origin BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX idx_mission_events_mission ON mission_events (care_mission_id, event_occurred_at ASC);
CREATE UNIQUE INDEX uq_mission_events_idempotency
  ON mission_events (care_mission_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE OR REPLACE FUNCTION prevent_mutation_append_only()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Table % is append-only; UPDATE and DELETE operations are prohibited.', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_mission_events_append_only
BEFORE UPDATE OR DELETE ON mission_events
FOR EACH ROW EXECUTE FUNCTION prevent_mutation_append_only();

CREATE TABLE mission_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  care_mission_id UUID NOT NULL REFERENCES care_missions(id) ON DELETE CASCADE,
  author_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  visibility_scope TEXT NOT NULL CHECK (visibility_scope IN ('INTERNAL_DISPATCH', 'CARE_TEAM', 'PATIENT_VISIBLE')),
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE mission_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  care_mission_id UUID NOT NULL REFERENCES care_missions(id) ON DELETE CASCADE,
  uploaded_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  document_kind TEXT NOT NULL CHECK (
    document_kind IN ('REFERRAL_SUMMARY', 'CONSENT_RECORD', 'HANDOVER_SHEET', 'INCIDENT_PHOTO', 'OTHER')
  ),
  storage_key TEXT NOT NULL,
  sha256_checksum TEXT NOT NULL,
  visibility_scope TEXT NOT NULL CHECK (visibility_scope IN ('DISPATCH', 'HOSPITAL', 'CLINICIAN', 'ADMIN')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE mission_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  care_mission_id UUID NOT NULL REFERENCES care_missions(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL CHECK (version_number >= 1),
  snapshot JSONB NOT NULL,
  changed_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  change_summary TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (care_mission_id, version_number)
);

CREATE TABLE mission_closures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  care_mission_id UUID NOT NULL UNIQUE REFERENCES care_missions(id) ON DELETE RESTRICT,
  closure_type TEXT NOT NULL CHECK (
    closure_type IN ('HANDOVER_COMPLETED', 'CANCELLED_BY_CALLER', 'RESOLVED_ON_SCENE', 'TRANSFERRED_EXTERNAL', 'EXCEPTION_CLOSED')
  ),
  closed_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  closure_evidence_ref TEXT,
  authorized_exception_reason TEXT,
  summary TEXT NOT NULL,
  closed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (
    closure_evidence_ref IS NOT NULL
    OR (authorized_exception_reason IS NOT NULL AND length(trim(authorized_exception_reason)) > 0)
  )
);
