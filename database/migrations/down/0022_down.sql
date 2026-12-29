-- Rollback for 0022_patient_clinical_intelligence.sql
-- Removes ONLY objects introduced by migration 0022.
-- WARNING: Dropping these tables will delete any clinical history or vital alert
--          acknowledgement records written after migration 0022. Do NOT execute
--          in production with live patient data; use forward-recovery instead.

DROP TABLE IF EXISTS patient_vital_alerts;
DROP TABLE IF EXISTS patient_family_history;
DROP TABLE IF EXISTS patient_immunizations;
DROP TABLE IF EXISTS patient_procedures;
DROP TABLE IF EXISTS patient_medications;
DROP TABLE IF EXISTS patient_conditions;
DROP TABLE IF EXISTS patient_allergies;

DROP INDEX IF EXISTS idx_patient_profiles_mrn_org;
DROP INDEX IF EXISTS idx_patient_profiles_scoped_mrn;

ALTER TABLE patient_profiles
  DROP COLUMN IF EXISTS longitude,
  DROP COLUMN IF EXISTS latitude,
  DROP COLUMN IF EXISTS address_line,
  DROP COLUMN IF EXISTS external_mrn_source_system,
  DROP COLUMN IF EXISTS external_mrn_issuing_org_id,
  DROP COLUMN IF EXISTS external_mrn,
  DROP COLUMN IF EXISTS blood_group,
  DROP COLUMN IF EXISTS gender_identity,
  DROP COLUMN IF EXISTS sex_assigned_at_birth,
  DROP COLUMN IF EXISTS date_of_birth;
