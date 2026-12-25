-- =============================================================================
-- Migration 0008: TRUSTNET Evidence Passport, One-Tap Shift Check-Ins &
--                 Operational Issues (Extends Prompt 02 Domain D cleanly)
-- =============================================================================

-- 1. Canonical Evidence Passport per participating operational resource
CREATE TABLE IF NOT EXISTS trustnet_passports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  resource_id UUID NOT NULL,
  resource_code TEXT NOT NULL,
  resource_type TEXT NOT NULL CHECK (
    resource_type IN (
      'AMBULANCE',
      'AMBULANCE_CREW',
      'HOSPITAL',
      'HOSPITAL_DEPARTMENT',
      'CAPABILITY',
      'EQUIPMENT',
      'ORG_CREDENTIAL'
    )
  ),
  verification_status TEXT NOT NULL CHECK (
    verification_status IN ('VERIFIED_CURRENT', 'REPORTED', 'STALE', 'UNKNOWN', 'SUSPENDED')
  ),
  verification_category TEXT NOT NULL,
  evidence_reference TEXT,
  evidence_type TEXT,
  submitted_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  verified_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  verification_timestamp TIMESTAMPTZ,
  expiry_timestamp TIMESTAMPTZ,
  next_check_timestamp TIMESTAMPTZ,
  last_reported_timestamp TIMESTAMPTZ,
  source_channel TEXT NOT NULL,
  verification_method TEXT,
  suspension_reason TEXT,
  status_reason TEXT NOT NULL,
  version_number INTEGER NOT NULL DEFAULT 1 CHECK (version_number >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (tenant_id, resource_type, resource_id)
);
CREATE INDEX IF NOT EXISTS idx_trustnet_passports_tenant_status
  ON trustnet_passports (tenant_id, resource_type, verification_status);

-- 2. Extend crew_shift_records with Prompt 05 shift check-in lifecycle fields
ALTER TABLE crew_shift_records
  ADD COLUMN IF NOT EXISTS assigned_supervisor_id UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS checkin_status TEXT NOT NULL DEFAULT 'UNCONFIRMED' CHECK (
    checkin_status IN ('UNCONFIRMED', 'ACKNOWLEDGED', 'RENEWED', 'ISSUE_REPORTED', 'EXPIRED')
  ),
  ADD COLUMN IF NOT EXISTS last_checkin_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS next_checkin_due TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS shift_status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (
    shift_status IN ('ACTIVE', 'EXPIRED', 'CLOSED', 'CREW_REPLACED')
  );

-- 3. One-Tap Shift Readiness Acknowledgements (idempotent, server-timestamped)
CREATE TABLE IF NOT EXISTS shift_readiness_checks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  shift_id UUID NOT NULL REFERENCES crew_shift_records(id) ON DELETE CASCADE,
  ambulance_id UUID NOT NULL REFERENCES ambulances(id) ON DELETE CASCADE,
  crew_member_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  response TEXT NOT NULL CHECK (response IN ('YES_READY', 'NO_ISSUE')),
  validity_minutes INTEGER NOT NULL DEFAULT 120 CHECK (validity_minutes > 0),
  acknowledged_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  valid_until TIMESTAMPTZ,
  idempotency_key TEXT,
  disclaimer TEXT NOT NULL DEFAULT 'Crew shift acknowledgement only; does not constitute independent physical certification.',
  UNIQUE (shift_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_shift_checks_ambulance ON shift_readiness_checks (ambulance_id, acknowledged_at DESC);

-- 4. Operational Issues reported via NO workflow (minor issues do not auto-suspend)
CREATE TABLE IF NOT EXISTS operational_issues (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  ambulance_id UUID NOT NULL REFERENCES ambulances(id) ON DELETE CASCADE,
  shift_id UUID REFERENCES crew_shift_records(id) ON DELETE SET NULL,
  reported_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  issue_category TEXT NOT NULL CHECK (
    issue_category IN (
      'OXYGEN_READINESS',
      'STRETCHER_ISSUE',
      'EQUIPMENT_ISSUE',
      'VEHICLE_ISSUE',
      'CREW_AVAILABILITY',
      'OTHER'
    )
  ),
  severity TEXT NOT NULL CHECK (severity IN ('MINOR', 'MODERATE', 'CRITICAL_SAFETY')),
  explanation TEXT,
  triggered_restriction BOOLEAN NOT NULL DEFAULT FALSE,
  resolution_status TEXT NOT NULL DEFAULT 'OPEN' CHECK (
    resolution_status IN ('OPEN', 'UNDER_REVIEW', 'RESOLVED', 'WAIVED')
  ),
  resolved_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  resolution_note TEXT,
  reported_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_operational_issues_ambulance ON operational_issues (ambulance_id, resolution_status);

-- 5. Handover match & unexplained re-referral flags for transparent Hospital Trust History
ALTER TABLE referral_handover_records
  ADD COLUMN IF NOT EXISTS referral_match_verified BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS mismatch_reason TEXT;

ALTER TABLE referral_requests
  ADD COLUMN IF NOT EXISTS is_re_referral BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS re_referral_reason_explained BOOLEAN NOT NULL DEFAULT TRUE;

-- 6. Extend resource_evidence review decision fields (separate claim vs decision)
ALTER TABLE resource_evidence
  ADD COLUMN IF NOT EXISTS submitted_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS corrects_evidence_id UUID REFERENCES resource_evidence(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS review_decision TEXT CHECK (
    review_decision IS NULL OR review_decision IN ('PENDING', 'APPROVED', 'REJECTED')
  ),
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT;
