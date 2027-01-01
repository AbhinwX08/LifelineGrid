-- Reversible down migration for 0034_lifecycle_remediation_workflows.sql
DROP TABLE IF EXISTS lifecycle_escalations;
DROP TABLE IF EXISTS clinical_encounters;
DROP TABLE IF EXISTS handover_reviews;
DROP TABLE IF EXISTS referral_withdrawals;
DROP TABLE IF EXISTS mission_cancellation_requests;
