-- =============================================================================
-- Migration 0015: Unified Domain Outbox for Real-Time Workspace SSE & Relay
-- Compatible with both PostgreSQL 16+ and PGlite WASM.
-- =============================================================================

CREATE TABLE IF NOT EXISTS domain_outbox_events (
  id BIGSERIAL PRIMARY KEY,
  event_id UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  event_type TEXT NOT NULL,
  channel_scope TEXT NOT NULL CHECK (
    channel_scope IN ('TENANT', 'ROLE', 'ORG', 'USER', 'MISSION')
  ),
  visibility_scope TEXT NOT NULL DEFAULT 'INTERNAL' CHECK (
    visibility_scope IN ('PUBLIC_STATUS', 'PATIENT_VISIBLE', 'CARE_TEAM', 'INTERNAL')
  ),
  care_mission_id UUID REFERENCES care_missions(id) ON DELETE SET NULL,
  target_role TEXT,
  target_org_id UUID REFERENCES organizations(id) ON DELETE SET NULL,
  target_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  payload JSONB NOT NULL DEFAULT '{}'::JSONB,
  is_simulated BOOLEAN NOT NULL DEFAULT FALSE,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  published_at TIMESTAMPTZ,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Fast polling for unpublished rows in strict monotonic order
CREATE INDEX IF NOT EXISTS idx_domain_outbox_unpublished
  ON domain_outbox_events (id ASC)
  WHERE published_at IS NULL;

-- Fast bounded replay for Last-Event-ID catch-up queries
CREATE INDEX IF NOT EXISTS idx_domain_outbox_tenant_seq
  ON domain_outbox_events (tenant_id, id DESC);

CREATE INDEX IF NOT EXISTS idx_domain_outbox_mission_seq
  ON domain_outbox_events (care_mission_id, id DESC)
  WHERE care_mission_id IS NOT NULL;
