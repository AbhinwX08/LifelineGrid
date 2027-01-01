-- Down migration 0030: Revert additive claim/lease columns on domain_outbox_events.

DROP INDEX IF EXISTS idx_domain_outbox_claimable;

ALTER TABLE domain_outbox_events
  DROP COLUMN IF EXISTS next_retry_at,
  DROP COLUMN IF EXISTS last_attempt_at,
  DROP COLUMN IF EXISTS claim_expires_at,
  DROP COLUMN IF EXISTS claimed_by;
