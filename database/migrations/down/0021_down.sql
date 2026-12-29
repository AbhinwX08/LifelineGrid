-- Rollback for 0021_medical_specialties_and_fk_indexes.sql
-- Removes ONLY objects introduced by migration 0021.
-- NOTE: Dropping medical_specialties removes any specialty rows added after migration.
--       Do not execute in production if Prompt 4+ tables reference medical_specialties.

DROP TABLE IF EXISTS medical_specialties;

DROP INDEX IF EXISTS idx_domain_outbox_target_user_id;
DROP INDEX IF EXISTS idx_domain_outbox_target_org_id;
DROP INDEX IF EXISTS idx_mission_events_organization_id;
DROP INDEX IF EXISTS idx_mission_events_actor_user_id;
DROP INDEX IF EXISTS idx_audit_events_organization_id;
DROP INDEX IF EXISTS idx_audit_events_actor_user_id;
DROP INDEX IF EXISTS idx_referral_review_version_id;
DROP INDEX IF EXISTS idx_referral_authorship_version_id;
DROP INDEX IF EXISTS idx_referral_authorship_clinician_id;
DROP INDEX IF EXISTS idx_referral_recipients_department_id;
DROP INDEX IF EXISTS idx_referral_recipients_hospital_id;
DROP INDEX IF EXISTS idx_referral_packets_care_mission_id;
DROP INDEX IF EXISTS idx_referral_tokens_referral_request_id;
DROP INDEX IF EXISTS idx_facility_capabilities_department_id;
DROP INDEX IF EXISTS idx_facility_capacity_records_department_id;
DROP INDEX IF EXISTS idx_professional_credentials_clinician_id;
DROP INDEX IF EXISTS idx_clinical_authorizations_clinician_id;
DROP INDEX IF EXISTS idx_clinician_profiles_organization_id;
DROP INDEX IF EXISTS idx_pvo_entered_by_user_id;
DROP INDEX IF EXISTS idx_ambulance_crews_ambulance_id;
DROP INDEX IF EXISTS idx_assignment_decisions_assignment_id;
DROP INDEX IF EXISTS idx_care_missions_location_record_id;
DROP INDEX IF EXISTS idx_rec_candidates_ambulance_id;
DROP INDEX IF EXISTS idx_err_eligibility_result_id;
