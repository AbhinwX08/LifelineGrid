-- Migration 0030: Additive recoverable claim/lease metadata for domain_outbox_events.
-- Preserves all historical published rows untouched and enables automatic crash recovery
-- when a relay worker claims an event and crashes before Redis acceptance or publish ack.

ALTER TABLE domain_outbox_events
  ADD COLUMN IF NOT EXISTS claimed_by TEXT,
  ADD COLUMN IF NOT EXISTS claim_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_attempt_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS next_retry_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_domain_outbox_claimable
  ON domain_outbox_events (id, next_retry_at, claim_expires_at)
  WHERE published_at IS NULL;
