-- Rollback for 0024_allergy_lock_and_alert_immutability.sql
-- Restores migration 0023 allergy trigger function and drops the alert transition guard.

DROP TRIGGER IF EXISTS trg_patient_vital_alert_transition ON patient_vital_alerts;
DROP FUNCTION IF EXISTS fn_guard_patient_vital_alert_transition();

CREATE OR REPLACE FUNCTION fn_check_patient_allergy_consistency()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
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
