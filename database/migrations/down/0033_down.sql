-- Rollback for migration 0033: Remove browser_event_acks table & indexes.
-- Safe to run without affecting domain_outbox_events, audit_events, or clinical tables.

DROP INDEX IF EXISTS idx_browser_event_acks_retention;
DROP INDEX IF EXISTS idx_browser_event_acks_tenant_state;
DROP TABLE IF EXISTS browser_event_acks;
