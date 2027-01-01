-- Migration 0029: Prompt 3 Idempotency & Handover Concurrency Hardening
-- Strictly additive & backwards-compatible; zero modification or deletion of existing rows.
-- Note: Historical mission ff683fbf-bd34-4669-a762-cec4fd416338 retains 2 pre-existing
-- ACKNOWLEDGED handover records from prior seeds; therefore the partial unique index
-- enforces uniqueness strictly on active HANDOVER_IN_PROGRESS records (0 existing duplicates).

ALTER TABLE event_idempotency_records
  ADD COLUMN IF NOT EXISTS actor_user_id UUID NULL REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS request_hash TEXT NULL,
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ NULL;

CREATE INDEX IF NOT EXISTS idx_event_idempotency_expires_at
  ON event_idempotency_records (expires_at)
  WHERE expires_at IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_one_in_progress_handover_per_mission
  ON referral_handover_records (care_mission_id)
  WHERE handover_status = 'HANDOVER_IN_PROGRESS';
