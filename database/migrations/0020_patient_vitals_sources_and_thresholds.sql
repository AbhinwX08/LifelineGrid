-- =============================================================================
-- Migration 0020: Centralized Patient Vitals Source Registry, Provenance
--                 Columns, and Optional Informational Thresholds
-- Compatible with both PostgreSQL 16+ and PGlite WASM.
-- Strictly additive — preserves all existing patient_vitals_observations rows.
-- =============================================================================

-- 1. Additive provenance columns on existing patient_vitals_observations
ALTER TABLE patient_vitals_observations
  ADD COLUMN IF NOT EXISTS source_type TEXT NOT NULL DEFAULT 'SIMULATED_DEMO'
    CHECK (source_type IN ('REAL_DEVICE', 'MANUAL_ENTRY', 'CLINICAL_RECORD', 'SIMULATED_DEMO'));

ALTER TABLE patient_vitals_observations
  ADD COLUMN IF NOT EXISTS source_reference TEXT;

ALTER TABLE patient_vitals_observations
  ADD COLUMN IF NOT EXISTS entered_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE patient_vitals_observations
  ADD COLUMN IF NOT EXISTS received_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE INDEX IF NOT EXISTS idx_pvo_tenant_patient_recorded
  ON patient_vitals_observations (tenant_id, patient_profile_id, recorded_at DESC)
  WHERE patient_profile_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_pvo_tenant_mission_recorded
  ON patient_vitals_observations (tenant_id, care_mission_id, recorded_at DESC)
  WHERE care_mission_id IS NOT NULL;

-- 2. Measurement source registry (truthful device / simulation / manual status)
CREATE TABLE IF NOT EXISTS patient_vital_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  patient_profile_id UUID NOT NULL REFERENCES patient_profiles(id) ON DELETE CASCADE,
  source_type TEXT NOT NULL CHECK (
    source_type IN ('REAL_DEVICE', 'MANUAL_ENTRY', 'CLINICAL_RECORD', 'SIMULATED_DEMO')
  ),
  source_name TEXT NOT NULL,
  device_identifier TEXT,
  connection_status TEXT NOT NULL DEFAULT 'DISCONNECTED' CHECK (
    connection_status IN ('SIMULATOR_ACTIVE', 'SIMULATOR_PAUSED', 'CONNECTED', 'DISCONNECTED', 'MANUAL_ONLY', 'UNAVAILABLE')
  ),
  last_sync_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (patient_profile_id, source_type, source_name)
);

CREATE INDEX IF NOT EXISTS idx_pvs_tenant_patient
  ON patient_vital_sources (tenant_id, patient_profile_id, updated_at DESC);

-- 3. Optional non-clinical informational reference thresholds per patient/metric
CREATE TABLE IF NOT EXISTS patient_vital_thresholds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  patient_profile_id UUID NOT NULL REFERENCES patient_profiles(id) ON DELETE CASCADE,
  metric_type TEXT NOT NULL CHECK (
    metric_type IN (
      'heart_rate_bpm',
      'spo2_pct',
      'systolic_mmhg',
      'diastolic_mmhg',
      'temperature_c',
      'respiratory_rate',
      'blood_glucose_mgdl'
    )
  ),
  lower_threshold DOUBLE PRECISION,
  upper_threshold DOUBLE PRECISION,
  unit TEXT NOT NULL,
  notes TEXT,
  configured_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  effective_from TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  effective_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (patient_profile_id, metric_type)
);

CREATE INDEX IF NOT EXISTS idx_pvt_tenant_patient
  ON patient_vital_thresholds (tenant_id, patient_profile_id);
