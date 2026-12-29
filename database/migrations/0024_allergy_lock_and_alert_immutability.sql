-- =============================================================================
-- Migration 0024: Allergy Per-Patient Concurrency Lock & Vital Alert
--                 Immutable Attribution Guard
-- Addresses findings from lifeline_grid_prompt3_final_integrity_review.md:
--   1. Adds pg_advisory_xact_lock per patient in fn_check_patient_allergy_consistency()
--      so concurrent ACTIVE vs NO_KNOWN_ALLERGY transactions cannot both commit.
--   2. Adds BEFORE UPDATE trigger on patient_vital_alerts preventing:
--        - Reopening/modifying terminal RESOLVED or DISMISSED alerts
--        - Overwriting non-null acknowledged_by_user_id / acknowledged_at
--      (Direct OPEN -> RESOLVED remains allowed.)
-- Compatible with PostgreSQL 16+ and PGlite WASM.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Serialize allergy consistency checks per patient_profile_id
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_check_patient_allergy_consistency()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  -- Serialize all allergy writes for the same patient within the transaction
  -- (zero contention across different patients; eliminates READ COMMITTED race).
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

-- -----------------------------------------------------------------------------
-- 2. Immutable historical attribution & terminal-state guard on patient_vital_alerts
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_guard_patient_vital_alert_transition()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.alert_status IN ('RESOLVED', 'DISMISSED') THEN
    RAISE EXCEPTION 'Terminal alert status % cannot be transitioned or reopened (alert %)', OLD.alert_status, OLD.id
      USING ERRCODE = '23514';
  END IF;

  IF OLD.acknowledged_by_user_id IS NOT NULL
     AND NEW.acknowledged_by_user_id IS DISTINCT FROM OLD.acknowledged_by_user_id THEN
    RAISE EXCEPTION 'acknowledged_by_user_id is immutable once recorded (alert %)', OLD.id
      USING ERRCODE = '23514';
  END IF;

  IF OLD.acknowledged_at IS NOT NULL
     AND NEW.acknowledged_at IS DISTINCT FROM OLD.acknowledged_at THEN
    RAISE EXCEPTION 'acknowledged_at is immutable once recorded (alert %)', OLD.id
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_patient_vital_alert_transition ON patient_vital_alerts;
CREATE TRIGGER trg_patient_vital_alert_transition
  BEFORE UPDATE ON patient_vital_alerts
  FOR EACH ROW
  EXECUTE FUNCTION fn_guard_patient_vital_alert_transition();
