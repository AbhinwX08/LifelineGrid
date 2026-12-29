-- =============================================================================
-- Migration 0025: Doctor & Hospital Intelligence (Prompt 4 of 6)
--   - Deterministic OLD+NEW per-patient lock hardening for allergy reassignment
--   - Cross-hospital department composite uniqueness + optional specialty_id
--   - Extends canonical professional_credentials (no duplicate credential master)
--   - Adds clinician_specialties (backfills 180 legacy labels as UNVERIFIED)
--   - Adds clinician_hospital_affiliations (multi-hospital + same-hospital dept FK)
--   - Adds clinician_duty_schedules, clinician_on_call_rosters, clinician_leave_records
--   - Adds hospital_equipment_inventory (distinct from ambulance_equipment)
-- Strictly additive & compatible with PostgreSQL 16+ and PGlite WASM.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Pre-migration safety hardening: deterministic dual-patient lock on
--    allergy reassignment (prevents swap race & deadlock without editing 0024)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_check_patient_allergy_consistency()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_first UUID;
  v_second UUID;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.patient_profile_id IS DISTINCT FROM NEW.patient_profile_id THEN
    IF OLD.patient_profile_id < NEW.patient_profile_id THEN
      v_first := OLD.patient_profile_id;
      v_second := NEW.patient_profile_id;
    ELSE
      v_first := NEW.patient_profile_id;
      v_second := OLD.patient_profile_id;
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended(v_first::text, 0));
    PERFORM pg_advisory_xact_lock(hashtextextended(v_second::text, 0));
  ELSE
    PERFORM pg_advisory_xact_lock(hashtextextended(NEW.patient_profile_id::text, 0));
  END IF;

  IF NEW.clinical_status = 'NO_KNOWN_ALLERGY' THEN
    IF EXISTS (
      SELECT 1 FROM patient_allergies
      WHERE patient_profile_id = NEW.patient_profile_id
        AND clinical_status = 'ACTIVE'
        AND id IS DISTINCT FROM NEW.id
    ) THEN
      RAISE EXCEPTION 'Cannot record NO_KNOWN_ALLERGY while an ACTIVE allergy exists for patient %', NEW.patient_profile_id
        USING ERRCODE = '23514';
    END IF;
  ELSIF NEW.clinical_status = 'ACTIVE' THEN
    IF EXISTS (
      SELECT 1 FROM patient_allergies
      WHERE patient_profile_id = NEW.patient_profile_id
        AND clinical_status = 'NO_KNOWN_ALLERGY'
        AND id IS DISTINCT FROM NEW.id
    ) THEN
      RAISE EXCEPTION 'Cannot record an ACTIVE allergy while NO_KNOWN_ALLERGY is active for patient %', NEW.patient_profile_id
        USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- 2. Hospital departments: enable composite same-hospital FK + optional specialty_id
-- -----------------------------------------------------------------------------
ALTER TABLE hospital_departments
  ADD CONSTRAINT uq_hospital_departments_id_hospital UNIQUE (id, hospital_id);

ALTER TABLE hospital_departments
  ADD COLUMN IF NOT EXISTS specialty_id UUID REFERENCES medical_specialties(id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS idx_hospital_departments_specialty_id
  ON hospital_departments (specialty_id)
  WHERE specialty_id IS NOT NULL;

-- -----------------------------------------------------------------------------
-- 3. Extend canonical professional_credentials (no duplicate credential master)
-- -----------------------------------------------------------------------------
ALTER TABLE professional_credentials
  ADD COLUMN IF NOT EXISTS qualification_title TEXT,
  ADD COLUMN IF NOT EXISTS awarding_institution TEXT,
  ADD COLUMN IF NOT EXISTS qualification_category TEXT
    CHECK (qualification_category IS NULL OR qualification_category IN (
      'DEGREE', 'FELLOWSHIP', 'BOARD_CERTIFICATION', 'LICENSE', 'SPECIALTY_CERTIFICATE', 'OTHER'
    )),
  ADD COLUMN IF NOT EXISTS specialty_id UUID REFERENCES medical_specialties(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS license_identifier TEXT,
  ADD COLUMN IF NOT EXISTS verified_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS source_type TEXT
    CHECK (source_type IS NULL OR source_type IN (
      'MANUAL_ENTRY', 'CLINICAL_RECORD', 'EXTERNAL_IMPORT', 'VERIFICATION_AUTHORITY', 'LEGACY_DERIVED', 'SIMULATED_DEMO'
    )),
  ADD COLUMN IF NOT EXISTS source_reference TEXT,
  ADD COLUMN IF NOT EXISTS revoked_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS revocation_reason TEXT;

ALTER TABLE professional_credentials
  ADD CONSTRAINT chk_prof_cred_dates
    CHECK (expires_at IS NULL OR expires_at >= issued_at);

CREATE INDEX IF NOT EXISTS idx_prof_cred_specialty_id
  ON professional_credentials (specialty_id)
  WHERE specialty_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_prof_cred_verified_state
  ON professional_credentials (verification_state, expires_at);

-- -----------------------------------------------------------------------------
-- 4. Clinician multi-specialty junction referencing canonical medical_specialties
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS clinician_specialties (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  clinician_profile_id UUID NOT NULL REFERENCES clinician_profiles(id) ON DELETE RESTRICT,
  specialty_id UUID NOT NULL REFERENCES medical_specialties(id) ON DELETE RESTRICT,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  verification_status TEXT NOT NULL DEFAULT 'UNVERIFIED' CHECK (
    verification_status IN ('UNVERIFIED', 'PENDING', 'VERIFIED', 'REJECTED', 'EXPIRED')
  ),
  verified_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  verified_at TIMESTAMPTZ,
  source_type TEXT NOT NULL DEFAULT 'MANUAL_ENTRY' CHECK (
    source_type IN ('MANUAL_ENTRY', 'CLINICAL_RECORD', 'EXTERNAL_IMPORT', 'VERIFICATION_AUTHORITY', 'LEGACY_DERIVED', 'SIMULATED_DEMO')
  ),
  source_reference TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  is_synthetic BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (clinician_profile_id, specialty_id),
  CONSTRAINT chk_clin_spec_verified_meta
    CHECK (verified_at IS NULL OR verified_by_user_id IS NOT NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_clin_spec_one_primary
  ON clinician_specialties (clinician_profile_id)
  WHERE is_primary = TRUE;

CREATE INDEX IF NOT EXISTS idx_clin_spec_specialty_id
  ON clinician_specialties (specialty_id, clinician_profile_id);

-- Backfill existing clinician_profiles.specialty_area verbatim as UNVERIFIED / LEGACY_DERIVED
INSERT INTO clinician_specialties (
  tenant_id, clinician_profile_id, specialty_id, is_primary,
  verification_status, source_type, source_reference, is_demo, is_synthetic
)
SELECT
  cp.tenant_id,
  cp.id,
  ms.id,
  TRUE,
  'UNVERIFIED',
  'LEGACY_DERIVED',
  'clinician_profiles.specialty_area:' || cp.specialty_area,
  cp.is_demo,
  cp.is_demo
FROM clinician_profiles cp
JOIN medical_specialties ms ON ms.source_legacy_label = cp.specialty_area
ON CONFLICT (clinician_profile_id, specialty_id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 5. Clinician-hospital affiliations (multi-hospital + same-hospital department FK)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS clinician_hospital_affiliations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  clinician_profile_id UUID NOT NULL REFERENCES clinician_profiles(id) ON DELETE RESTRICT,
  hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
  department_id UUID,
  affiliation_type TEXT NOT NULL CHECK (
    affiliation_type IN ('FULL_TIME', 'PART_TIME', 'VISITING', 'CONSULTANT', 'CONTRACT', 'EMERGENCY_ON_CALL')
  ),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (
    status IN ('ACTIVE', 'INACTIVE', 'PENDING', 'SUSPENDED', 'ENDED')
  ),
  start_date DATE,
  end_date DATE,
  verification_status TEXT NOT NULL DEFAULT 'UNVERIFIED' CHECK (
    verification_status IN ('UNVERIFIED', 'PENDING', 'VERIFIED', 'REJECTED', 'EXPIRED')
  ),
  verified_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  verified_at TIMESTAMPTZ,
  source_type TEXT NOT NULL DEFAULT 'MANUAL_ENTRY' CHECK (
    source_type IN ('MANUAL_ENTRY', 'CLINICAL_RECORD', 'EXTERNAL_IMPORT', 'VERIFICATION_AUTHORITY', 'LEGACY_DERIVED', 'SIMULATED_DEMO')
  ),
  source_reference TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  is_synthetic BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_clin_affil_dept_hospital
    FOREIGN KEY (department_id, hospital_id)
    REFERENCES hospital_departments(id, hospital_id)
    ON DELETE RESTRICT,
  CONSTRAINT chk_clin_affil_dates
    CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_clin_affil_unique_active
  ON clinician_hospital_affiliations (
    clinician_profile_id,
    hospital_id,
    COALESCE(department_id, '00000000-0000-0000-0000-000000000000'::uuid),
    affiliation_type
  )
  WHERE status = 'ACTIVE';

CREATE INDEX IF NOT EXISTS idx_clin_affil_clinician_status
  ON clinician_hospital_affiliations (clinician_profile_id, status);

CREATE INDEX IF NOT EXISTS idx_clin_affil_hospital_dept_status
  ON clinician_hospital_affiliations (hospital_id, department_id, status);

-- -----------------------------------------------------------------------------
-- 6. Clinician duty schedules (distinct from real-time availability)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS clinician_duty_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  clinician_profile_id UUID NOT NULL REFERENCES clinician_profiles(id) ON DELETE RESTRICT,
  affiliation_id UUID REFERENCES clinician_hospital_affiliations(id) ON DELETE RESTRICT,
  hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
  department_id UUID,
  duty_start TIMESTAMPTZ NOT NULL,
  duty_end TIMESTAMPTZ NOT NULL,
  duty_type TEXT NOT NULL DEFAULT 'REGULAR' CHECK (
    duty_type IN ('REGULAR', 'EMERGENCY_SHIFT', 'SURGERY', 'ROUNDING', 'CLINIC', 'TRAINING', 'OTHER')
  ),
  schedule_status TEXT NOT NULL DEFAULT 'SCHEDULED' CHECK (
    schedule_status IN ('SCHEDULED', 'ACTIVE', 'COMPLETED', 'CANCELLED')
  ),
  created_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  source_type TEXT NOT NULL DEFAULT 'MANUAL_ENTRY' CHECK (
    source_type IN ('MANUAL_ENTRY', 'EXTERNAL_IMPORT', 'SIMULATED_DEMO')
  ),
  notes TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  is_synthetic BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_clin_duty_dept_hospital
    FOREIGN KEY (department_id, hospital_id)
    REFERENCES hospital_departments(id, hospital_id)
    ON DELETE RESTRICT,
  CONSTRAINT chk_clin_duty_range
    CHECK (duty_end > duty_start)
);

CREATE INDEX IF NOT EXISTS idx_clin_duty_clinician_time
  ON clinician_duty_schedules (clinician_profile_id, duty_start, duty_end);

CREATE INDEX IF NOT EXISTS idx_clin_duty_hospital_time
  ON clinician_duty_schedules (hospital_id, department_id, duty_start);

-- -----------------------------------------------------------------------------
-- 7. Clinician on-call rosters (separate from ordinary duty schedules)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS clinician_on_call_rosters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  clinician_profile_id UUID NOT NULL REFERENCES clinician_profiles(id) ON DELETE RESTRICT,
  hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
  department_id UUID,
  on_call_start TIMESTAMPTZ NOT NULL,
  on_call_end TIMESTAMPTZ NOT NULL,
  on_call_role TEXT NOT NULL,
  escalation_priority INTEGER NOT NULL DEFAULT 1 CHECK (escalation_priority >= 1),
  assignment_status TEXT NOT NULL DEFAULT 'SCHEDULED' CHECK (
    assignment_status IN ('SCHEDULED', 'ACTIVE', 'COMPLETED', 'CANCELLED', 'UNREACHABLE')
  ),
  contact_reference TEXT,
  created_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  source_type TEXT NOT NULL DEFAULT 'MANUAL_ENTRY' CHECK (
    source_type IN ('MANUAL_ENTRY', 'EXTERNAL_IMPORT', 'SIMULATED_DEMO')
  ),
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  is_synthetic BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_clin_oncall_dept_hospital
    FOREIGN KEY (department_id, hospital_id)
    REFERENCES hospital_departments(id, hospital_id)
    ON DELETE RESTRICT,
  CONSTRAINT chk_clin_oncall_range
    CHECK (on_call_end > on_call_start)
);

CREATE INDEX IF NOT EXISTS idx_clin_oncall_hospital_time
  ON clinician_on_call_rosters (hospital_id, department_id, on_call_start, escalation_priority);

CREATE INDEX IF NOT EXISTS idx_clin_oncall_clinician_time
  ON clinician_on_call_rosters (clinician_profile_id, on_call_start);

-- -----------------------------------------------------------------------------
-- 8. Clinician leave records
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS clinician_leave_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  clinician_profile_id UUID NOT NULL REFERENCES clinician_profiles(id) ON DELETE RESTRICT,
  leave_category TEXT NOT NULL CHECK (
    leave_category IN ('ANNUAL', 'SICK', 'EMERGENCY', 'ACADEMIC', 'PARENTAL', 'OTHER')
  ),
  leave_start TIMESTAMPTZ NOT NULL,
  leave_end TIMESTAMPTZ NOT NULL,
  approval_status TEXT NOT NULL DEFAULT 'REQUESTED' CHECK (
    approval_status IN ('REQUESTED', 'APPROVED', 'REJECTED', 'CANCELLED')
  ),
  approved_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  source_type TEXT NOT NULL DEFAULT 'MANUAL_ENTRY' CHECK (
    source_type IN ('MANUAL_ENTRY', 'EXTERNAL_IMPORT', 'SIMULATED_DEMO')
  ),
  notes TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  is_synthetic BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_clin_leave_range
    CHECK (leave_end > leave_start),
  CONSTRAINT chk_clin_leave_approval_meta
    CHECK (approved_at IS NULL OR approved_by_user_id IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_clin_leave_clinician_time
  ON clinician_leave_records (clinician_profile_id, leave_start, leave_end);

-- -----------------------------------------------------------------------------
-- 9. Hospital equipment inventory (distinct from ambulance_equipment)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS hospital_equipment_inventory (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
  department_id UUID,
  equipment_category TEXT NOT NULL,
  equipment_name TEXT NOT NULL,
  asset_tag TEXT,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
  operational_status TEXT NOT NULL DEFAULT 'UNKNOWN' CHECK (
    operational_status IN ('AVAILABLE', 'IN_USE', 'UNDER_MAINTENANCE', 'OUT_OF_SERVICE', 'RESERVED', 'UNKNOWN')
  ),
  equipment_condition TEXT CHECK (
    equipment_condition IS NULL OR equipment_condition IN ('EXCELLENT', 'GOOD', 'FAIR', 'DEGRADED', 'FAULTY', 'UNKNOWN')
  ),
  location_in_hospital TEXT,
  last_inspected_at TIMESTAMPTZ,
  next_inspection_due_date DATE,
  maintenance_status TEXT NOT NULL DEFAULT 'UNKNOWN' CHECK (
    maintenance_status IN ('CURRENT', 'DUE_SOON', 'OVERDUE', 'IN_PROGRESS', 'UNKNOWN')
  ),
  source_type TEXT NOT NULL DEFAULT 'MANUAL_ENTRY' CHECK (
    source_type IN ('MANUAL_ENTRY', 'EXTERNAL_IMPORT', 'ASSET_SYSTEM', 'SIMULATED_DEMO')
  ),
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  is_synthetic BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_hosp_equip_dept_hospital
    FOREIGN KEY (department_id, hospital_id)
    REFERENCES hospital_departments(id, hospital_id)
    ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_hosp_equip_hospital_asset_tag
  ON hospital_equipment_inventory (hospital_id, asset_tag)
  WHERE asset_tag IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_hosp_equip_hospital_status
  ON hospital_equipment_inventory (hospital_id, department_id, operational_status);
