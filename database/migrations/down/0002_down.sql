-- Reversible rollback for Migration 0002 (development/test only)
DROP TABLE IF EXISTS mission_closures CASCADE;
DROP TABLE IF EXISTS mission_versions CASCADE;
DROP TABLE IF EXISTS mission_documents CASCADE;
DROP TABLE IF EXISTS mission_notes CASCADE;
DROP TABLE IF EXISTS mission_events CASCADE;
DROP TABLE IF EXISTS mission_status_history CASCADE;
DROP TABLE IF EXISTS mission_participants CASCADE;
DROP TABLE IF EXISTS care_missions CASCADE;
DROP TABLE IF EXISTS resource_state_history CASCADE;
DROP TABLE IF EXISTS evidence_expiry_records CASCADE;
DROP TABLE IF EXISTS verification_records CASCADE;
DROP TABLE IF EXISTS resource_evidence CASCADE;
DROP TABLE IF EXISTS verification_policies CASCADE;
DROP TABLE IF EXISTS verification_sources CASCADE;
DROP TABLE IF EXISTS evidence_types CASCADE;
DROP FUNCTION IF EXISTS prevent_mutation_append_only() CASCADE;
