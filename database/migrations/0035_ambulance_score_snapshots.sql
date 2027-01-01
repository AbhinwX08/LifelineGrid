-- 0035_ambulance_score_snapshots.sql
-- Additive, non-destructive auditable history for the Ambulance Performance Score & Ranking System.
-- Scores are computed exclusively server-side from operational records; no manual editing is permitted.

CREATE TABLE IF NOT EXISTS ambulance_score_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  ambulance_id UUID NOT NULL REFERENCES ambulances(id) ON DELETE CASCADE,
  vehicle_code TEXT NOT NULL,
  calculation_version TEXT NOT NULL,
  overall_score NUMERIC(5, 2) NOT NULL CHECK (overall_score >= 0 AND overall_score <= 100),
  performance_category TEXT NOT NULL CHECK (
    performance_category IN ('EXCELLENT', 'GOOD', 'AVERAGE', 'NEEDS_REVIEW')
  ),
  fleet_rank INTEGER NOT NULL CHECK (fleet_rank >= 1),
  fleet_total INTEGER NOT NULL CHECK (fleet_total >= 1),
  data_completeness_pct NUMERIC(5, 2) NOT NULL CHECK (
    data_completeness_pct >= 0 AND data_completeness_pct <= 100
  ),
  vehicle_score NUMERIC(5, 2) NOT NULL CHECK (vehicle_score >= 0 AND vehicle_score <= 100),
  crew_score NUMERIC(5, 2) NOT NULL CHECK (crew_score >= 0 AND crew_score <= 100),
  source_fingerprint TEXT NOT NULL,
  breakdown_json JSONB NOT NULL,
  strengths_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  weaknesses_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_demo BOOLEAN NOT NULL DEFAULT TRUE,
  computed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Prevent duplicate snapshots for the exact same underlying operational state.
CREATE UNIQUE INDEX IF NOT EXISTS uq_ambulance_score_fingerprint
  ON ambulance_score_snapshots (ambulance_id, calculation_version, source_fingerprint);

CREATE INDEX IF NOT EXISTS idx_ambulance_score_lookup
  ON ambulance_score_snapshots (ambulance_id, computed_at DESC);

CREATE INDEX IF NOT EXISTS idx_ambulance_score_tenant
  ON ambulance_score_snapshots (tenant_id, computed_at DESC);
