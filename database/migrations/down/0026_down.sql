-- Rollback for 0026_ambulance_ecosystem_integration.sql
-- Removes ONLY objects added by migration 0026; leaves legacy capacity untouched.

DROP INDEX IF EXISTS idx_ecn_consent_id;
ALTER TABLE emergency_contact_notifications
  DROP COLUMN IF EXISTS attempted_count,
  DROP COLUMN IF EXISTS consent_id;

ALTER TABLE emergency_contact_consents
  DROP CONSTRAINT IF EXISTS chk_ecc_expiry,
  DROP COLUMN IF EXISTS expires_at;

DROP VIEW IF EXISTS v_hospital_capacity_reconciliation;

ALTER TABLE referral_care_offers
  DROP CONSTRAINT IF EXISTS fk_care_offer_dept_hospital;

ALTER TABLE hospital_bed_reservations
  DROP CONSTRAINT IF EXISTS chk_bed_res_expiry,
  DROP CONSTRAINT IF EXISTS fk_bed_res_dept_hospital;

ALTER TABLE hospital_bed_ledger
  DROP CONSTRAINT IF EXISTS fk_bed_ledger_dept_hospital;

DROP INDEX IF EXISTS idx_amb_assign_one_active_per_vehicle;

DROP TABLE IF EXISTS ambulance_maintenance_records;

ALTER TABLE ambulances
  DROP COLUMN IF EXISTS fuel_updated_at,
  DROP COLUMN IF EXISTS fuel_level_pct;

ALTER TABLE crew_members
  DROP CONSTRAINT IF EXISTS chk_crew_cert_dates,
  DROP COLUMN IF EXISTS certification_expires_at,
  DROP COLUMN IF EXISTS certification_issued_at,
  DROP COLUMN IF EXISTS certification_verified_state;
