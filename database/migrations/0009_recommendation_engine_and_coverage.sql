-- =============================================================================
-- Migration 0009: Eligibility-First Recommendation Engine & Coverage Guard
-- Extends existing Prompt 02 Domain F tables cleanly (PGlite & Postgres 16 compatible).
-- =============================================================================

-- Extend ambulance_service_zones with cross-district policy flag
ALTER TABLE ambulance_service_zones
  ADD COLUMN IF NOT EXISTS cross_district_support_allowed BOOLEAN NOT NULL DEFAULT TRUE;

-- Extend ambulance_recommendations with expiry, versioning & decision tracking
ALTER TABLE ambulance_recommendations
  ADD COLUMN IF NOT EXISTS algorithm_version TEXT NOT NULL DEFAULT 'eligibility-v1.0',
  ADD COLUMN IF NOT EXISTS policy_version TEXT NOT NULL DEFAULT 'ELIGIBILITY-GATES-V1',
  ADD COLUMN IF NOT EXISTS decision_status TEXT NOT NULL DEFAULT 'PENDING_REVIEW' CHECK (
    decision_status IN ('PENDING_REVIEW', 'ACCEPTED', 'OVERRIDDEN', 'SUPERSEDED', 'EXPIRED', 'ESCALATED')
  ),
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS coverage_summary_json JSONB NOT NULL DEFAULT '{}'::JSONB,
  ADD COLUMN IF NOT EXISTS requirements_snapshot_json JSONB NOT NULL DEFAULT '{}'::JSONB;

-- Extend recommendation_candidates with transparent ETA source, home zone, reserve & explanation details
ALTER TABLE recommendation_candidates
  ADD COLUMN IF NOT EXISTS eta_source TEXT,
  ADD COLUMN IF NOT EXISTS is_simulated_eta BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS distance_basis TEXT,
  ADD COLUMN IF NOT EXISTS home_zone_id UUID REFERENCES ambulance_service_zones(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS home_zone_code TEXT,
  ADD COLUMN IF NOT EXISTS remaining_eligible_after INTEGER,
  ADD COLUMN IF NOT EXISTS min_reserve_units INTEGER,
  ADD COLUMN IF NOT EXISTS reserve_breached BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS exclusion_codes TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS capability_match_status TEXT CHECK (
    capability_match_status IS NULL OR capability_match_status IN ('COMPLETE', 'INCOMPLETE', 'UNKNOWN')
  ),
  ADD COLUMN IF NOT EXISTS explanation_json JSONB NOT NULL DEFAULT '{}'::JSONB;

-- Point-in-time Coverage Guard snapshots
CREATE TABLE IF NOT EXISTS coverage_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  service_zone_id UUID NOT NULL REFERENCES ambulance_service_zones(id) ON DELETE RESTRICT,
  recommendation_id UUID REFERENCES ambulance_recommendations(id) ON DELETE SET NULL,
  registered_count INTEGER NOT NULL CHECK (registered_count >= 0),
  operationally_available_count INTEGER NOT NULL CHECK (operationally_available_count >= 0),
  committed_count INTEGER NOT NULL CHECK (committed_count >= 0),
  verified_eligible_count INTEGER NOT NULL CHECK (verified_eligible_count >= 0),
  min_reserve_units INTEGER NOT NULL CHECK (min_reserve_units >= 0),
  reserve_margin INTEGER NOT NULL,
  captured_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_coverage_snapshots_zone ON coverage_snapshots (service_zone_id, captured_at DESC);

-- Explicit authorised Coverage Override records (never bypasses SUSPENDED or mandatory gates!)
CREATE TABLE IF NOT EXISTS coverage_overrides (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  care_mission_id UUID NOT NULL REFERENCES care_missions(id) ON DELETE RESTRICT,
  recommendation_id UUID NOT NULL REFERENCES ambulance_recommendations(id) ON DELETE RESTRICT,
  assignment_id UUID REFERENCES ambulance_assignments(id) ON DELETE SET NULL,
  ambulance_id UUID NOT NULL REFERENCES ambulances(id) ON DELETE RESTRICT,
  home_zone_id UUID NOT NULL REFERENCES ambulance_service_zones(id) ON DELETE RESTRICT,
  authorized_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  eligible_before INTEGER NOT NULL CHECK (eligible_before >= 0),
  eligible_after INTEGER NOT NULL CHECK (eligible_after >= 0),
  min_reserve_units INTEGER NOT NULL CHECK (min_reserve_units >= 0),
  override_reason TEXT NOT NULL CHECK (length(trim(override_reason)) >= 5),
  overridden_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_coverage_overrides_mission ON coverage_overrides (care_mission_id);
