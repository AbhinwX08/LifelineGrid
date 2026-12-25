-- Reversible rollback for Migration 0007 (development/test only)
DROP TABLE IF EXISTS emergency_contact_configs CASCADE;
DROP TABLE IF EXISTS mission_public_access_tokens CASCADE;
DROP TABLE IF EXISTS mission_outbox_events CASCADE;
DROP TABLE IF EXISTS mission_duplicate_signals CASCADE;
DROP TABLE IF EXISTS mission_exceptions CASCADE;

DROP INDEX IF EXISTS idx_mission_events_timeline;
ALTER TABLE mission_events
  DROP COLUMN IF EXISTS visibility_scope,
  DROP COLUMN IF EXISTS corrects_event_id,
  DROP COLUMN IF EXISTS reason,
  DROP COLUMN IF EXISTS schema_version,
  DROP COLUMN IF EXISTS tenant_id;

ALTER TABLE emergency_requests
  DROP COLUMN IF EXISTS callback_reference,
  ALTER COLUMN requester_user_id SET NOT NULL;

ALTER TABLE care_missions
  DROP COLUMN IF EXISTS reopened_from_closure,
  DROP COLUMN IF EXISTS duplicate_review_status,
  DROP COLUMN IF EXISTS callback_reference,
  ALTER COLUMN created_by_user_id SET NOT NULL;
