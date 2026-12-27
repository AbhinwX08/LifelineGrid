-- =============================================================================
-- Migration 0018: Versioned Referral Care Offers & Preliminary Care Plans
-- Additive migration — does NOT modify existing referral or mission tables.
-- Reversible via down/0018_down.sql. PGlite & PostgreSQL 16+ compatible.
-- Care offers are preliminary operational coordination plans ONLY — never
-- final diagnoses, prescriptions, or authoritative clinical orders.
-- =============================================================================

CREATE TABLE IF NOT EXISTS referral_care_offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  care_mission_id UUID NOT NULL REFERENCES care_missions(id) ON DELETE RESTRICT,
  referral_request_id UUID NOT NULL REFERENCES referral_requests(id) ON DELETE RESTRICT,
  hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
  receiving_department_id UUID REFERENCES hospital_departments(id) ON DELETE SET NULL,
  bed_reservation_id UUID,
  version_number INTEGER NOT NULL CHECK (version_number >= 1),
  previous_offer_id UUID REFERENCES referral_care_offers(id) ON DELETE SET NULL,
  status TEXT NOT NULL CHECK (
    status IN ('DRAFT', 'SUBMITTED', 'ACKNOWLEDGED', 'REVISED', 'WITHDRAWN')
  ),
  available_specialty TEXT,
  proposed_care_pathway TEXT NOT NULL,
  preparation_status TEXT NOT NULL CHECK (
    preparation_status IN ('NOT_STARTED', 'PREPARING', 'READY', 'CONSTRAINED', 'UNKNOWN')
  ),
  readiness_state TEXT NOT NULL CHECK (
    readiness_state IN ('ESTIMATED', 'CONFIRMED_OPERATIONAL', 'PENDING_CONFIRMATION')
  ),
  operational_instructions TEXT,
  arrival_coordination_note TEXT,
  responsible_team TEXT,
  is_clinical_order BOOLEAN NOT NULL DEFAULT FALSE CHECK (is_clinical_order = FALSE),
  authored_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  acknowledged_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  acknowledged_at TIMESTAMPTZ,
  withdrawal_reason TEXT,
  idempotency_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (referral_request_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_referral_care_offers_referral
  ON referral_care_offers (tenant_id, referral_request_id, version_number DESC);

CREATE INDEX IF NOT EXISTS idx_referral_care_offers_mission
  ON referral_care_offers (tenant_id, care_mission_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS uq_referral_care_offers_idempotency
  ON referral_care_offers (tenant_id, referral_request_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
