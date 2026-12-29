-- Rollback for 0023_patient_clinical_safety_hardening.sql
-- Losslessly restores migration 0022 constraints without dropping any table or row.

ALTER TABLE patient_profiles
  DROP CONSTRAINT IF EXISTS chk_patient_profiles_lat_lng_pair,
  DROP CONSTRAINT IF EXISTS chk_patient_profiles_lng_range,
  DROP CONSTRAINT IF EXISTS chk_patient_profiles_lat_range;

DROP TRIGGER IF EXISTS trg_patient_allergy_consistency ON patient_allergies;
DROP FUNCTION IF EXISTS fn_check_patient_allergy_consistency();
DROP INDEX IF EXISTS idx_patient_allergies_unique_nka;

ALTER TABLE patient_vital_alerts
  DROP CONSTRAINT IF EXISTS chk_pva_lifecycle_consistency,
  DROP CONSTRAINT IF EXISTS patient_vital_alerts_obs_patient_fkey,
  ADD CONSTRAINT patient_vital_alerts_observation_id_fkey
    FOREIGN KEY (observation_id) REFERENCES patient_vitals_observations(id) ON DELETE CASCADE,
  DROP CONSTRAINT IF EXISTS patient_vital_alerts_patient_profile_id_fkey,
  ADD CONSTRAINT patient_vital_alerts_patient_profile_id_fkey
    FOREIGN KEY (patient_profile_id) REFERENCES patient_profiles(id) ON DELETE CASCADE;

ALTER TABLE patient_vitals_observations
  DROP CONSTRAINT IF EXISTS uq_pvo_id_patient_profile;

ALTER TABLE patient_family_history
  DROP CONSTRAINT IF EXISTS patient_family_history_patient_profile_id_fkey,
  ADD CONSTRAINT patient_family_history_patient_profile_id_fkey
    FOREIGN KEY (patient_profile_id) REFERENCES patient_profiles(id) ON DELETE CASCADE;

ALTER TABLE patient_immunizations
  DROP CONSTRAINT IF EXISTS patient_immunizations_patient_profile_id_fkey,
  ADD CONSTRAINT patient_immunizations_patient_profile_id_fkey
    FOREIGN KEY (patient_profile_id) REFERENCES patient_profiles(id) ON DELETE CASCADE;

ALTER TABLE patient_procedures
  DROP CONSTRAINT IF EXISTS patient_procedures_patient_profile_id_fkey,
  ADD CONSTRAINT patient_procedures_patient_profile_id_fkey
    FOREIGN KEY (patient_profile_id) REFERENCES patient_profiles(id) ON DELETE CASCADE;

ALTER TABLE patient_medications
  DROP CONSTRAINT IF EXISTS patient_medications_patient_profile_id_fkey,
  ADD CONSTRAINT patient_medications_patient_profile_id_fkey
    FOREIGN KEY (patient_profile_id) REFERENCES patient_profiles(id) ON DELETE CASCADE;

ALTER TABLE patient_conditions
  DROP CONSTRAINT IF EXISTS patient_conditions_patient_profile_id_fkey,
  ADD CONSTRAINT patient_conditions_patient_profile_id_fkey
    FOREIGN KEY (patient_profile_id) REFERENCES patient_profiles(id) ON DELETE CASCADE;

ALTER TABLE patient_allergies
  DROP CONSTRAINT IF EXISTS patient_allergies_patient_profile_id_fkey,
  ADD CONSTRAINT patient_allergies_patient_profile_id_fkey
    FOREIGN KEY (patient_profile_id) REFERENCES patient_profiles(id) ON DELETE CASCADE;
