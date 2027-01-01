-- Down migration 0031: Revert MVCC transaction watermark and DLQ failure timestamp columns.

DROP INDEX IF EXISTS idx_domain_outbox_tx_watermark;

ALTER TABLE domain_outbox_events
  DROP COLUMN IF EXISTS last_failed_at,
  DROP COLUMN IF EXISTS first_failed_at,
  DROP COLUMN IF EXISTS tx_id;
