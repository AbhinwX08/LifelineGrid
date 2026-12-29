-- =============================================================================
-- Migration 0022: Patient & Clinical Intelligence Architecture (Prompt 3 of 6)
-- Compatible with PostgreSQL 16+ and PGlite WASM.
-- Strictly additive (expand-and-contract):
--   - Extends canonical patient_profiles with optional nullable fields
--   - Adds 6 normalized clinical-history tables linked to patient_profiles
--   - Adds patient_vital_alerts for multi-alert lifecycle & acknowledgement
--   - Preserves ALL existing columns, enums, rows, and alert_flag semantics
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Additive nullable enrichment on canonical patient_profiles
-- -----------------------------------------------------------------------------
ALTER TABLE patient_profiles
  ADD COLUMN IF NOT EXISTS date_of_birth DATE,
  ADD COLUMN IF NOT EXISTS sex_assigned_at_birth TEXT
    CHECK (sex_assigned_at_birth IS NULL OR sex_assigned_at_birth IN ('FEMALE', 'MALE', 'INTERSEX', 'UNKNOWN', 'DECLINED_TO_STATE')),
  ADD COLUMN IF NOT EXISTS gender_identity TEXT,
  ADD COLUMN IF NOT EXISTS blood_group TEXT
    CHECK (blood_group IS NULL OR blood_group IN ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'UNKNOWN')),
  ADD COLUMN IF NOT EXISTS external_mrn TEXT,
  ADD COLUMN IF NOT EXISTS external_mrn_issuing_org_id UUID REFERENCES organizations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS external_mrn_source_system TEXT,
  ADD COLUMN IF NOT EXISTS address_line TEXT,
  ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION;

-- Scoped uniqueness for external MRNs (NEVER globally unique across orgs)
CREATE UNIQUE INDEX IF NOT EXISTS idx_patient_profiles_scoped_mrn
  ON patient_profiles (tenant_id, external_mrn_issuing_org_id, external_mrn)
  WHERE external_mrn IS NOT NULL AND external_mrn_issuing_org_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_patient_profiles_mrn_org
  ON patient_profiles (external_mrn_issuing_org_id)
  WHERE external_mrn_issuing_org_id IS NOT NULL;

-- -----------------------------------------------------------------------------
-- 2. Normalized Clinical History Tables (all referencing patient_profiles)
-- -----------------------------------------------------------------------------

-- 2A. Patient Allergies (explicitly separates UNKNOWN, NO_KNOWN_ALLERGY, ACTIVE)
CREATE TABLE IF NOT EXISTS patient_allergies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  patient_profile_id UUID NOT NULL REFERENCES patient_profiles(id) ON DELETE CASCADE,
  allergen_name TEXT NOT NULL,
  allergy_category TEXT CHECK (allergy_category IS NULL OR allergy_category IN ('MEDICATION', 'FOOD', 'ENVIRONMENT', 'BIOLOGIC', 'OTHER', 'UNKNOWN')),
  reaction_description TEXT,
  severity TEXT CHECK (severity IS NULL OR severity IN ('MILD', 'MODERATE', 'SEVERE', 'LIFE_THREATENING', 'UNKNOWN')),
  clinical_status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (
    clinical_status IN ('ACTIVE', 'INACTIVE', 'RESOLVED', 'NO_KNOWN_ALLERGY', 'UNKNOWN', 'ENTERED_IN_ERROR')
  ),
  verification_status TEXT NOT NULL DEFAULT 'UNCONFIRMED' CHECK (
    verification_status IN ('UNCONFIRMED', 'CONFIRMED', 'REFUTED', 'ENTERED_IN_ERROR')
  ),
  source_type TEXT NOT NULL DEFAULT 'MANUAL_ENTRY' CHECK (
    source_type IN ('REAL_DEVICE', 'MANUAL_ENTRY', 'CLINICAL_RECORD', 'EXTERNAL_IMPORT', 'PATIENT_REPORTED', 'SIMULATED_DEMO')
  ),
  recorded_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  notes TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  is_synthetic BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_patient_allergies_patient_status
  ON patient_allergies (tenant_id, patient_profile_id, clinical_status);

CREATE INDEX IF NOT EXISTS idx_patient_allergies_recorded_by
  ON patient_allergies (recorded_by_user_id)
  WHERE recorded_by_user_id IS NOT NULL;

-- 2B. Patient Medical Conditions
CREATE TABLE IF NOT EXISTS patient_conditions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  patient_profile_id UUID NOT NULL REFERENCES patient_profiles(id) ON DELETE CASCADE,
  condition_name TEXT NOT NULL,
  code_system TEXT,
  code_value TEXT,
  clinical_description TEXT,
  clinical_status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (
    clinical_status IN ('ACTIVE', 'RECURRENCE', 'RELAPSE', 'INACTIVE', 'REMISSION', 'RESOLVED', 'UNKNOWN', 'ENTERED_IN_ERROR')
  ),
  severity TEXT CHECK (severity IS NULL OR severity IN ('MILD', 'MODERATE', 'SEVERE', 'CRITICAL', 'UNKNOWN')),
  onset_date DATE,
  resolution_date DATE,
  verification_status TEXT NOT NULL DEFAULT 'UNCONFIRMED' CHECK (
    verification_status IN ('UNCONFIRMED', 'PROVISIONAL', 'CONFIRMED', 'REFUTED', 'ENTERED_IN_ERROR')
  ),
  source_type TEXT NOT NULL DEFAULT 'MANUAL_ENTRY' CHECK (
    source_type IN ('MANUAL_ENTRY', 'CLINICAL_RECORD', 'EXTERNAL_IMPORT', 'PATIENT_REPORTED', 'SIMULATED_DEMO')
  ),
  recorded_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  notes TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  is_synthetic BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_patient_conditions_dates
    CHECK (resolution_date IS NULL OR onset_date IS NULL OR resolution_date >= onset_date)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_patient_conditions_unique_active
  ON patient_conditions (patient_profile_id, lower(condition_name))
  WHERE clinical_status = 'ACTIVE';

CREATE INDEX IF NOT EXISTS idx_patient_conditions_patient_status
  ON patient_conditions (tenant_id, patient_profile_id, clinical_status);

CREATE INDEX IF NOT EXISTS idx_patient_conditions_recorded_by
  ON patient_conditions (recorded_by_user_id)
  WHERE recorded_by_user_id IS NOT NULL;

-- 2C. Patient Medications (explicitly separates ACTIVE vs HISTORICAL)
CREATE TABLE IF NOT EXISTS patient_medications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  patient_profile_id UUID NOT NULL REFERENCES patient_profiles(id) ON DELETE CASCADE,
  medication_name TEXT NOT NULL,
  code_system TEXT,
  code_value TEXT,
  dosage TEXT,
  route TEXT,
  frequency TEXT,
  start_date DATE,
  end_date DATE,
  medication_status TEXT NOT NULL DEFAULT 'UNKNOWN' CHECK (
    medication_status IN ('ACTIVE', 'ON_HOLD', 'COMPLETED', 'STOPPED', 'HISTORICAL', 'UNKNOWN', 'ENTERED_IN_ERROR')
  ),
  prescribing_clinician_id UUID REFERENCES clinician_profiles(id) ON DELETE SET NULL,
  verification_status TEXT NOT NULL DEFAULT 'UNCONFIRMED' CHECK (
    verification_status IN ('UNCONFIRMED', 'CONFIRMED', 'REFUTED', 'ENTERED_IN_ERROR')
  ),
  source_type TEXT NOT NULL DEFAULT 'MANUAL_ENTRY' CHECK (
    source_type IN ('MANUAL_ENTRY', 'CLINICAL_RECORD', 'EXTERNAL_IMPORT', 'PATIENT_REPORTED', 'SIMULATED_DEMO')
  ),
  recorded_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  notes TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  is_synthetic BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_patient_medications_dates
    CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS idx_patient_medications_patient_status
  ON patient_medications (tenant_id, patient_profile_id, medication_status);

CREATE INDEX IF NOT EXISTS idx_patient_medications_prescriber
  ON patient_medications (prescribing_clinician_id)
  WHERE prescribing_clinician_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_patient_medications_recorded_by
  ON patient_medications (recorded_by_user_id)
  WHERE recorded_by_user_id IS NOT NULL;

-- 2D. Patient Procedures & Surgeries (distinguishes PLANNED vs COMPLETED/HISTORICAL)
CREATE TABLE IF NOT EXISTS patient_procedures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  patient_profile_id UUID NOT NULL REFERENCES patient_profiles(id) ON DELETE CASCADE,
  procedure_name TEXT NOT NULL,
  procedure_category TEXT,
  procedure_status TEXT NOT NULL DEFAULT 'HISTORICAL' CHECK (
    procedure_status IN ('PLANNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'HISTORICAL', 'UNKNOWN', 'ENTERED_IN_ERROR')
  ),
  procedure_date DATE,
  facility_hospital_id UUID REFERENCES hospitals(id) ON DELETE SET NULL,
  performing_clinician_id UUID REFERENCES clinician_profiles(id) ON DELETE SET NULL,
  outcome_notes TEXT,
  verification_status TEXT NOT NULL DEFAULT 'UNCONFIRMED' CHECK (
    verification_status IN ('UNCONFIRMED', 'CONFIRMED', 'REFUTED', 'ENTERED_IN_ERROR')
  ),
  source_type TEXT NOT NULL DEFAULT 'MANUAL_ENTRY' CHECK (
    source_type IN ('MANUAL_ENTRY', 'CLINICAL_RECORD', 'EXTERNAL_IMPORT', 'PATIENT_REPORTED', 'SIMULATED_DEMO')
  ),
  recorded_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  is_synthetic BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_patient_procedures_patient_status
  ON patient_procedures (tenant_id, patient_profile_id, procedure_status);

CREATE INDEX IF NOT EXISTS idx_patient_procedures_facility
  ON patient_procedures (facility_hospital_id)
  WHERE facility_hospital_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_patient_procedures_clinician
  ON patient_procedures (performing_clinician_id)
  WHERE performing_clinician_id IS NOT NULL;

-- 2E. Patient Immunizations
CREATE TABLE IF NOT EXISTS patient_immunizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  patient_profile_id UUID NOT NULL REFERENCES patient_profiles(id) ON DELETE CASCADE,
  vaccine_name TEXT NOT NULL,
  dose_number INTEGER CHECK (dose_number IS NULL OR dose_number > 0),
  administration_date DATE,
  manufacturer TEXT,
  lot_number TEXT,
  administering_provider TEXT,
  verification_status TEXT NOT NULL DEFAULT 'UNCONFIRMED' CHECK (
    verification_status IN ('UNCONFIRMED', 'CONFIRMED', 'REFUTED', 'ENTERED_IN_ERROR')
  ),
  source_type TEXT NOT NULL DEFAULT 'MANUAL_ENTRY' CHECK (
    source_type IN ('MANUAL_ENTRY', 'CLINICAL_RECORD', 'EXTERNAL_IMPORT', 'PATIENT_REPORTED', 'SIMULATED_DEMO')
  ),
  recorded_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  notes TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  is_synthetic BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_patient_immunizations_patient
  ON patient_immunizations (tenant_id, patient_profile_id, administration_date DESC);

-- 2F. Patient Family History (minimal non-identifying relative info only)
CREATE TABLE IF NOT EXISTS patient_family_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  patient_profile_id UUID NOT NULL REFERENCES patient_profiles(id) ON DELETE CASCADE,
  relationship TEXT NOT NULL,
  condition_name TEXT NOT NULL,
  age_of_onset_years INTEGER CHECK (age_of_onset_years IS NULL OR (age_of_onset_years >= 0 AND age_of_onset_years <= 130)),
  relevance_status TEXT NOT NULL DEFAULT 'RECORDED' CHECK (
    relevance_status IN ('RECORDED', 'HIGH_RELEVANCE', 'RESOLVED', 'UNKNOWN', 'ENTERED_IN_ERROR')
  ),
  source_type TEXT NOT NULL DEFAULT 'PATIENT_REPORTED' CHECK (
    source_type IN ('MANUAL_ENTRY', 'CLINICAL_RECORD', 'EXTERNAL_IMPORT', 'PATIENT_REPORTED', 'SIMULATED_DEMO')
  ),
  recorded_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  notes TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  is_synthetic BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_patient_family_history_patient
  ON patient_family_history (tenant_id, patient_profile_id);

-- -----------------------------------------------------------------------------
-- 3. Vital-Sign Alert Lifecycle & Acknowledgement (multi-alert per observation)
--    Separates: observation recorded -> alert generated -> acknowledged -> resolved
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS patient_vital_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  patient_profile_id UUID NOT NULL REFERENCES patient_profiles(id) ON DELETE CASCADE,
  observation_id BIGINT NOT NULL REFERENCES patient_vitals_observations(id) ON DELETE CASCADE,
  metric_type TEXT NOT NULL CHECK (
    metric_type IN (
      'heart_rate_bpm',
      'spo2_pct',
      'systolic_mmhg',
      'diastolic_mmhg',
      'temperature_c',
      'respiratory_rate',
      'blood_glucose_mgdl',
      'pain_score',
      'consciousness_code',
      'ecg_rhythm',
      'composite'
    )
  ),
  severity TEXT NOT NULL DEFAULT 'WARNING' CHECK (
    severity IN ('INFO', 'WARNING', 'CRITICAL')
  ),
  alert_message TEXT NOT NULL,
  alert_status TEXT NOT NULL DEFAULT 'OPEN' CHECK (
    alert_status IN ('OPEN', 'ACKNOWLEDGED', 'RESOLVED', 'DISMISSED')
  ),
  triggered_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  acknowledged_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  acknowledged_at TIMESTAMPTZ,
  acknowledgement_note TEXT,
  resolved_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  resolved_at TIMESTAMPTZ,
  resolution_note TEXT,
  is_simulated BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_pva_ack_consistency
    CHECK (acknowledged_at IS NULL OR acknowledged_by_user_id IS NOT NULL),
  CONSTRAINT chk_pva_resolve_after_trigger
    CHECK (resolved_at IS NULL OR resolved_at >= triggered_at)
);

CREATE INDEX IF NOT EXISTS idx_pva_tenant_patient_status
  ON patient_vital_alerts (tenant_id, patient_profile_id, alert_status, triggered_at DESC);

CREATE INDEX IF NOT EXISTS idx_pva_observation_id
  ON patient_vital_alerts (observation_id);

CREATE INDEX IF NOT EXISTS idx_pva_ack_by_user_id
  ON patient_vital_alerts (acknowledged_by_user_id)
  WHERE acknowledged_by_user_id IS NOT NULL;
