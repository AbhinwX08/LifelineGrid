-- =============================================================================
-- Migration 0023: Patient & Clinical Safety Hardening
-- Implements fixes #2-#6 from lifeline_grid_prompt3_safety_review.md:
--   - #2: Switch ON DELETE CASCADE -> ON DELETE RESTRICT on all 6 clinical
--         history tables and patient_vital_alerts
--   - #3: Enforce patient-observation consistency via composite FK on
--         patient_vital_alerts(observation_id, patient_profile_id)
--   - #4: Enforce strict alert lifecycle CHECK constraints for OPEN,
--         ACKNOWLEDGED, RESOLVED, DISMISSED
--   - #5: Prevent duplicate NO_KNOWN_ALLERGY and simultaneous ACTIVE +
--         NO_KNOWN_ALLERGY rows per patient
--   - #6: Add latitude/longitude range & pairing CHECK constraints on
--         patient_profiles
-- Strictly compatible with PostgreSQL 16+ and PGlite WASM.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- #2. Restrict hard-deletion of patient profiles with clinical history
-- -----------------------------------------------------------------------------
ALTER TABLE patient_allergies
  DROP CONSTRAINT IF EXISTS patient_allergies_patient_profile_id_fkey,
  ADD CONSTRAINT patient_allergies_patient_profile_id_fkey
    FOREIGN KEY (patient_profile_id) REFERENCES patient_profiles(id) ON DELETE RESTRICT;

ALTER TABLE patient_conditions
  DROP CONSTRAINT IF EXISTS patient_conditions_patient_profile_id_fkey,
  ADD CONSTRAINT patient_conditions_patient_profile_id_fkey
    FOREIGN KEY (patient_profile_id) REFERENCES patient_profiles(id) ON DELETE RESTRICT;

ALTER TABLE patient_medications
  DROP CONSTRAINT IF EXISTS patient_medications_patient_profile_id_fkey,
  ADD CONSTRAINT patient_medications_patient_profile_id_fkey
    FOREIGN KEY (patient_profile_id) REFERENCES patient_profiles(id) ON DELETE RESTRICT;

ALTER TABLE patient_procedures
  DROP CONSTRAINT IF EXISTS patient_procedures_patient_profile_id_fkey,
  ADD CONSTRAINT patient_procedures_patient_profile_id_fkey
    FOREIGN KEY (patient_profile_id) REFERENCES patient_profiles(id) ON DELETE RESTRICT;

ALTER TABLE patient_immunizations
  DROP CONSTRAINT IF EXISTS patient_immunizations_patient_profile_id_fkey,
  ADD CONSTRAINT patient_immunizations_patient_profile_id_fkey
    FOREIGN KEY (patient_profile_id) REFERENCES patient_profiles(id) ON DELETE RESTRICT;

ALTER TABLE patient_family_history
  DROP CONSTRAINT IF EXISTS patient_family_history_patient_profile_id_fkey,
  ADD CONSTRAINT patient_family_history_patient_profile_id_fkey
    FOREIGN KEY (patient_profile_id) REFERENCES patient_profiles(id) ON DELETE RESTRICT;

-- -----------------------------------------------------------------------------
-- #3. Enforce patient-observation consistency on patient_vital_alerts
-- -----------------------------------------------------------------------------
ALTER TABLE patient_vitals_observations
  ADD CONSTRAINT uq_pvo_id_patient_profile UNIQUE (id, patient_profile_id);

ALTER TABLE patient_vital_alerts
  DROP CONSTRAINT IF EXISTS patient_vital_alerts_patient_profile_id_fkey,
  ADD CONSTRAINT patient_vital_alerts_patient_profile_id_fkey
    FOREIGN KEY (patient_profile_id) REFERENCES patient_profiles(id) ON DELETE RESTRICT;

ALTER TABLE patient_vital_alerts
  DROP CONSTRAINT IF EXISTS patient_vital_alerts_observation_id_fkey,
  ADD CONSTRAINT patient_vital_alerts_obs_patient_fkey
    FOREIGN KEY (observation_id, patient_profile_id)
    REFERENCES patient_vitals_observations(id, patient_profile_id)
    ON DELETE RESTRICT;

-- -----------------------------------------------------------------------------
-- #4. Strict alert lifecycle CHECK constraints
-- -----------------------------------------------------------------------------
ALTER TABLE patient_vital_alerts
  ADD CONSTRAINT chk_pva_lifecycle_consistency CHECK (
    (
      alert_status = 'OPEN'
      AND acknowledged_at IS NULL
      AND acknowledged_by_user_id IS NULL
      AND resolved_at IS NULL
      AND resolved_by_user_id IS NULL
    ) OR (
      alert_status = 'ACKNOWLEDGED'
      AND acknowledged_at IS NOT NULL
      AND acknowledged_by_user_id IS NOT NULL
      AND resolved_at IS NULL
      AND resolved_by_user_id IS NULL
    ) OR (
      alert_status IN ('RESOLVED', 'DISMISSED')
      AND resolved_at IS NOT NULL
      AND resolved_by_user_id IS NOT NULL
      AND (acknowledged_at IS NULL OR resolved_at >= acknowledged_at)
    )
  );

-- -----------------------------------------------------------------------------
-- #5. Allergy state consistency (unique NKA + no ACTIVE with NKA)
-- -----------------------------------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS idx_patient_allergies_unique_nka
  ON patient_allergies (patient_profile_id)
  WHERE clinical_status = 'NO_KNOWN_ALLERGY';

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

DROP TRIGGER IF EXISTS trg_patient_allergy_consistency ON patient_allergies;
CREATE TRIGGER trg_patient_allergy_consistency
  BEFORE INSERT OR UPDATE OF patient_profile_id, clinical_status
  ON patient_allergies
  FOR EACH ROW
  EXECUTE FUNCTION fn_check_patient_allergy_consistency();

-- -----------------------------------------------------------------------------
-- #6. Patient residential latitude/longitude range & pairing checks
-- -----------------------------------------------------------------------------
ALTER TABLE patient_profiles
  ADD CONSTRAINT chk_patient_profiles_lat_range
    CHECK (latitude IS NULL OR (latitude >= -90 AND latitude <= 90)),
  ADD CONSTRAINT chk_patient_profiles_lng_range
    CHECK (longitude IS NULL OR (longitude >= -180 AND longitude <= 180)),
  ADD CONSTRAINT chk_patient_profiles_lat_lng_pair
    CHECK ((latitude IS NULL) = (longitude IS NULL));
