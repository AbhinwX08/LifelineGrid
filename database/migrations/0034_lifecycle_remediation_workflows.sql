-- =============================================================================
-- Migration 0034: Lifecycle Remediation Workflows (L1–L5)
-- Strictly additive. Extends existing Care Mission, Referral, Handover, and
-- Scheduler architecture with zero duplicate event buses or state machines.
-- Reversible via down/0034_down.sql. PostgreSQL 16+ & PGlite compatible.
-- =============================================================================

-- L1: Patient-initiated cancellation request & Dispatcher review/decision
CREATE TABLE IF NOT EXISTS mission_cancellation_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  care_mission_id UUID NOT NULL REFERENCES care_missions(id) ON DELETE RESTRICT,
  requested_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  requested_by_role TEXT NOT NULL,
  reason_code TEXT NOT NULL CHECK (
    reason_code IN (
      'ASSISTANCE_NO_LONGER_NEEDED',
      'ACCIDENTAL_REQUEST',
      'DUPLICATE_REQUEST',
      'ALTERNATIVE_TRANSPORT',
      'PATIENT_RECOVERED',
      'SAFETY_CONCERN',
      'OTHER'
    )
  ),
  reason_detail TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING_REVIEW' CHECK (
    status IN ('PENDING_REVIEW', 'NEEDS_CLARIFICATION', 'ACCEPTED', 'REJECTED', 'ESCALATED', 'WITHDRAWN')
  ),
  dispatcher_note TEXT,
  clarification_question TEXT,
  clarification_response TEXT,
  decided_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  decided_at TIMESTAMPTZ,
  mission_state_at_request TEXT NOT NULL,
  mission_state_at_decision TEXT,
  operationally_committed BOOLEAN NOT NULL DEFAULT FALSE,
  idempotency_key TEXT,
  version_number INTEGER NOT NULL DEFAULT 1 CHECK (version_number >= 1),
  due_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_one_active_cancel_request_per_mission
  ON mission_cancellation_requests (care_mission_id)
  WHERE status IN ('PENDING_REVIEW', 'NEEDS_CLARIFICATION', 'ESCALATED');

CREATE UNIQUE INDEX IF NOT EXISTS uq_cancel_request_idempotency
  ON mission_cancellation_requests (tenant_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_cancel_requests_tenant_status
  ON mission_cancellation_requests (tenant_id, status, due_at ASC);

-- L2: Hospital withdrawal of an accepted referral (immutable audit record;
--     preserves original referral_decisions & ACCEPTED history intact).
CREATE TABLE IF NOT EXISTS referral_withdrawals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  referral_request_id UUID NOT NULL REFERENCES referral_requests(id) ON DELETE RESTRICT,
  care_mission_id UUID NOT NULL REFERENCES care_missions(id) ON DELETE RESTRICT,
  hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
  withdrawn_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  previous_referral_status TEXT NOT NULL,
  withdrawal_reason_code TEXT NOT NULL CHECK (
    withdrawal_reason_code IN (
      'EMERGENCY_CAPACITY_LOSS',
      'CRITICAL_EQUIPMENT_FAILURE',
      'SPECIALIST_UNAVAILABLE',
      'FACILITY_DIVERSION',
      'SAFETY_INCIDENT',
      'WRONG_ACCEPTANCE',
      'OTHER'
    )
  ),
  explanation TEXT NOT NULL,
  downstream_handover_checked BOOLEAN NOT NULL DEFAULT TRUE,
  bed_reservation_released_id UUID,
  idempotency_key TEXT,
  withdrawn_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_referral_withdrawal_once
  ON referral_withdrawals (referral_request_id);

CREATE UNIQUE INDEX IF NOT EXISTS uq_referral_withdrawal_idempotency
  ON referral_withdrawals (tenant_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_referral_withdrawals_tenant_mission
  ON referral_withdrawals (tenant_id, care_mission_id, withdrawn_at DESC);

-- L3: Clinician / receiving handover review (preserves original referral_handover_records
--     and supports RETURNED_FOR_CLARIFICATION / REJECTED / SUPERSEDED resubmission chain).
CREATE TABLE IF NOT EXISTS handover_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  handover_record_id UUID NOT NULL REFERENCES referral_handover_records(id) ON DELETE RESTRICT,
  care_mission_id UUID NOT NULL REFERENCES care_missions(id) ON DELETE RESTRICT,
  reviewer_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  reviewer_role TEXT NOT NULL,
  review_status TEXT NOT NULL CHECK (
    review_status IN ('RECEIVED', 'ACCEPTED', 'RETURNED_FOR_CLARIFICATION', 'REJECTED', 'SUPERSEDED')
  ),
  reason_code TEXT,
  review_notes TEXT,
  supersedes_review_id UUID REFERENCES handover_reviews(id) ON DELETE RESTRICT,
  resubmission_sequence INTEGER NOT NULL DEFAULT 1 CHECK (resubmission_sequence >= 1),
  idempotency_key TEXT,
  due_at TIMESTAMPTZ,
  reviewed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_handover_review_idempotency
  ON handover_reviews (tenant_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_handover_reviews_handover
  ON handover_reviews (handover_record_id, resubmission_sequence DESC, reviewed_at DESC);

CREATE INDEX IF NOT EXISTS idx_handover_reviews_tenant_status
  ON handover_reviews (tenant_id, review_status, reviewed_at DESC);

-- L4: Clinical Encounter record (strictly separate from hospital bed discharge,
--     ambulance mission completion, referral closure, and emergency case closure).
CREATE TABLE IF NOT EXISTS clinical_encounters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  encounter_code TEXT NOT NULL UNIQUE,
  care_mission_id UUID REFERENCES care_missions(id) ON DELETE RESTRICT,
  patient_profile_id UUID REFERENCES patient_profiles(id) ON DELETE RESTRICT,
  hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
  handover_record_id UUID REFERENCES referral_handover_records(id) ON DELETE SET NULL,
  attending_clinician_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  encounter_status TEXT NOT NULL DEFAULT 'OPEN' CHECK (
    encounter_status IN ('OPEN', 'UNDER_OBSERVATION', 'DISCHARGED')
  ),
  disposition_code TEXT CHECK (
    disposition_code IS NULL OR disposition_code IN (
      'DISCHARGED_HOME',
      'TRANSFERRED_INPATIENT',
      'TRANSFERRED_EXTERNAL',
      'LEFT_AGAINST_ADVICE',
      'DECEASED',
      'OTHER'
    )
  ),
  discharge_summary TEXT,
  follow_up_instructions TEXT,
  discharged_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  opened_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  discharged_at TIMESTAMPTZ,
  version_number INTEGER NOT NULL DEFAULT 1 CHECK (version_number >= 1),
  idempotency_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (
    encounter_status <> 'DISCHARGED'
    OR (disposition_code IS NOT NULL AND discharged_at IS NOT NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_clinical_encounter_idempotency
  ON clinical_encounters (tenant_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_clinical_encounters_tenant_status
  ON clinical_encounters (tenant_id, encounter_status, opened_at DESC);

CREATE INDEX IF NOT EXISTS idx_clinical_encounters_mission
  ON clinical_encounters (care_mission_id);

-- L5: Durable, idempotent lifecycle escalation queue (never silently mutates clinical state).
CREATE TABLE IF NOT EXISTS lifecycle_escalations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  entity_type TEXT NOT NULL CHECK (
    entity_type IN ('CANCELLATION_REQUEST', 'REFERRAL_WITHDRAWAL', 'HANDOVER_REVIEW', 'CLINICAL_ENCOUNTER', 'MISSION')
  ),
  entity_id UUID NOT NULL,
  care_mission_id UUID REFERENCES care_missions(id) ON DELETE SET NULL,
  escalation_kind TEXT NOT NULL CHECK (
    escalation_kind IN (
      'CANCELLATION_REVIEW_OVERDUE',
      'HANDOVER_REVIEW_OVERDUE',
      'ENCOUNTER_OPEN_OVERDUE',
      'REFERRAL_WITHDRAWN_UNASSIGNED',
      'COMMITTED_CANCELLATION_ESCALATED'
    )
  ),
  severity TEXT NOT NULL DEFAULT 'HIGH' CHECK (severity IN ('MEDIUM', 'HIGH', 'CRITICAL')),
  escalation_status TEXT NOT NULL DEFAULT 'OPEN' CHECK (
    escalation_status IN ('OPEN', 'ACKNOWLEDGED', 'RESOLVED')
  ),
  summary TEXT NOT NULL,
  detected_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  acknowledged_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  acknowledged_at TIMESTAMPTZ,
  acknowledgement_note TEXT,
  resolved_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_open_lifecycle_escalation
  ON lifecycle_escalations (tenant_id, entity_type, entity_id, escalation_kind)
  WHERE escalation_status = 'OPEN';

CREATE INDEX IF NOT EXISTS idx_lifecycle_escalations_tenant_status
  ON lifecycle_escalations (tenant_id, escalation_status, detected_at DESC);
