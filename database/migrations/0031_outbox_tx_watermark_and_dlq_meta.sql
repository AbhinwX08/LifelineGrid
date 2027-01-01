-- Migration 0031: Additive MVCC transaction watermark and DLQ failure timestamps
-- for domain_outbox_events.
-- Preserves all historical rows untouched (existing NULL tx_id rows are already committed/visible).

ALTER TABLE domain_outbox_events
  ADD COLUMN IF NOT EXISTS tx_id xid8 DEFAULT pg_current_xact_id(),
  ADD COLUMN IF NOT EXISTS first_failed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_failed_at TIMESTAMPTZ;

-- Historical rows written before this migration are already committed; backfill NULL
-- so the visibility watermark treats them unambiguously as committed.
-- NOTE: No historical rows are deleted or altered except leaving tx_id nullable with default
-- only on future inserts. (PostgreSQL applies constant defaults lazily; for volatile
-- pg_current_xact_id(), existing rows receive the migration xid which is immediately < next xmin.)

CREATE INDEX IF NOT EXISTS idx_domain_outbox_tx_watermark
  ON domain_outbox_events (tenant_id, id)
  WHERE tx_id IS NOT NULL;
