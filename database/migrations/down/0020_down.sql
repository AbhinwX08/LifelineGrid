-- Rollback for 0020_patient_vitals_sources_and_thresholds.sql
DROP TABLE IF EXISTS patient_vital_thresholds;
DROP TABLE IF EXISTS patient_vital_sources;

DROP INDEX IF EXISTS idx_pvo_tenant_mission_recorded;
DROP INDEX IF EXISTS idx_pvo_tenant_patient_recorded;

ALTER TABLE patient_vitals_observations
  DROP COLUMN IF EXISTS received_at,
  DROP COLUMN IF EXISTS entered_by_user_id,
  DROP COLUMN IF EXISTS source_reference,
  DROP COLUMN IF EXISTS source_type;
