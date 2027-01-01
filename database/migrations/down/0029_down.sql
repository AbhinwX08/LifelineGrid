-- Down migration for 0029_idempotency_hardening.sql

DROP INDEX IF EXISTS uq_one_in_progress_handover_per_mission;
DROP INDEX IF EXISTS idx_event_idempotency_expires_at;

ALTER TABLE event_idempotency_records
  DROP COLUMN IF EXISTS expires_at,
  DROP COLUMN IF EXISTS request_hash,
  DROP COLUMN IF EXISTS actor_user_id;
