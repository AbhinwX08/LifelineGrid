-- Rollback for migration 0032: Remove event_runtime_instances heartbeat table.
-- Safe to run without altering any business, clinical, mission, or audit tables.

DROP INDEX IF EXISTS idx_event_runtime_instances_heartbeat;
DROP TABLE IF EXISTS event_runtime_instances;
