-- Rollback for Migration 0015: Unified Domain Outbox
DROP TABLE IF EXISTS domain_outbox_events CASCADE;
