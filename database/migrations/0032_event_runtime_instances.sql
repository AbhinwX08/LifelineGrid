-- Migration 0032: Shared, durable, non-PII API instance heartbeats & distributed
-- event-health diagnostics (Prompt 7B / H5).
-- Stores per-instance cumulative telemetry snapshots (written atomically via UPSERT
-- by each instance — zero cross-instance read-modify-write races, zero secrets or PII).

CREATE TABLE IF NOT EXISTS event_runtime_instances (
  instance_id TEXT PRIMARY KEY,
  instance_role TEXT NOT NULL DEFAULT 'API',
  app_version TEXT NOT NULL DEFAULT 'unknown',
  status TEXT NOT NULL DEFAULT 'HEALTHY'
    CHECK (status IN ('HEALTHY', 'DEGRADED', 'DRAINING', 'STOPPED')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_heartbeat_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  active_sse_streams INTEGER NOT NULL DEFAULT 0 CHECK (active_sse_streams >= 0),
  relay_active BOOLEAN NOT NULL DEFAULT FALSE,
  relay_total_relayed BIGINT NOT NULL DEFAULT 0 CHECK (relay_total_relayed >= 0),
  relay_total_errors BIGINT NOT NULL DEFAULT 0 CHECK (relay_total_errors >= 0),
  relay_total_recovered_claims BIGINT NOT NULL DEFAULT 0 CHECK (relay_total_recovered_claims >= 0),
  relay_last_tick_at TIMESTAMPTZ,
  replay_requests_total BIGINT NOT NULL DEFAULT 0 CHECK (replay_requests_total >= 0),
  resync_required_total BIGINT NOT NULL DEFAULT 0 CHECK (resync_required_total >= 0),
  sweep_active BOOLEAN NOT NULL DEFAULT FALSE,
  sweep_total_runs BIGINT NOT NULL DEFAULT 0 CHECK (sweep_total_runs >= 0),
  sweep_total_errors BIGINT NOT NULL DEFAULT 0 CHECK (sweep_total_errors >= 0),
  sweep_total_lock_skips BIGINT NOT NULL DEFAULT 0 CHECK (sweep_total_lock_skips >= 0),
  sweep_total_assignments_timed_out BIGINT NOT NULL DEFAULT 0 CHECK (sweep_total_assignments_timed_out >= 0),
  sweep_total_referrals_expired BIGINT NOT NULL DEFAULT 0 CHECK (sweep_total_referrals_expired >= 0),
  sweep_total_tenants_skipped_no_admin BIGINT NOT NULL DEFAULT 0 CHECK (sweep_total_tenants_skipped_no_admin >= 0),
  sweep_total_tenants_failed BIGINT NOT NULL DEFAULT 0 CHECK (sweep_total_tenants_failed >= 0),
  retention_total_outbox_deleted BIGINT NOT NULL DEFAULT 0 CHECK (retention_total_outbox_deleted >= 0),
  retention_total_idempotency_deleted BIGINT NOT NULL DEFAULT 0 CHECK (retention_total_idempotency_deleted >= 0),
  redis_configured BOOLEAN NOT NULL DEFAULT FALSE,
  redis_publisher_connected BOOLEAN NOT NULL DEFAULT FALSE,
  redis_subscriber_connected BOOLEAN NOT NULL DEFAULT FALSE,
  last_error_category TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_event_runtime_instances_heartbeat
  ON event_runtime_instances (last_heartbeat_at DESC);
