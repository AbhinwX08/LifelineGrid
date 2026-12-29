-- Rollback for 0025_doctor_hospital_intelligence.sql
-- Removes ONLY objects added by migration 0025 and restores the 0024 allergy trigger.

DROP TABLE IF EXISTS hospital_equipment_inventory;
DROP TABLE IF EXISTS clinician_leave_records;
DROP TABLE IF EXISTS clinician_on_call_rosters;
DROP TABLE IF EXISTS clinician_duty_schedules;
DROP TABLE IF EXISTS clinician_hospital_affiliations;
DROP TABLE IF EXISTS clinician_specialties;

DROP INDEX IF EXISTS idx_prof_cred_verified_state;
DROP INDEX IF EXISTS idx_prof_cred_specialty_id;

ALTER TABLE professional_credentials
  DROP CONSTRAINT IF EXISTS chk_prof_cred_dates,
  DROP COLUMN IF EXISTS revocation_reason,
  DROP COLUMN IF EXISTS revoked_at,
  DROP COLUMN IF EXISTS source_reference,
  DROP COLUMN IF EXISTS source_type,
  DROP COLUMN IF EXISTS verified_at,
  DROP COLUMN IF EXISTS verified_by_user_id,
  DROP COLUMN IF EXISTS license_identifier,
  DROP COLUMN IF EXISTS specialty_id,
  DROP COLUMN IF EXISTS qualification_category,
  DROP COLUMN IF EXISTS awarding_institution,
  DROP COLUMN IF EXISTS qualification_title;

DROP INDEX IF EXISTS idx_hospital_departments_specialty_id;

ALTER TABLE hospital_departments
  DROP COLUMN IF EXISTS specialty_id,
  DROP CONSTRAINT IF EXISTS uq_hospital_departments_id_hospital;

CREATE OR REPLACE FUNCTION fn_check_patient_allergy_consistency()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.patient_profile_id::text, 0));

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
