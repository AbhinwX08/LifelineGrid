-- Migration 0033: C3 Browser Event Processing Acknowledgements (Prompt 7A)
-- Tracks per-(tenant, event, user, browser-tab consumer) processing outcomes
-- strictly WITHOUT storing clinical payloads, session secrets, or tx_id/xmin.
-- IMPORTANT: A browser processing acknowledgement NEVER implies clinical
-- workflow completion (mission accept, referral accept, or handover).

CREATE TABLE IF NOT EXISTS browser_event_acks (
  id BIGSERIAL PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  event_id UUID NOT NULL,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workspace_type TEXT NOT NULL CHECK (
    workspace_type IN ('PATIENT', 'DISPATCHER', 'AMBULANCE', 'HOSPITAL', 'CLINICIAN', 'ADMIN')
  ),
  consumer_id TEXT NOT NULL CHECK (char_length(consumer_id) BETWEEN 4 AND 96),
  ack_state TEXT NOT NULL CHECK (ack_state IN ('PROCESSED', 'FAILED', 'RETRY_REQUIRED')),
  attempt_count INTEGER NOT NULL DEFAULT 1 CHECK (attempt_count >= 1),
  duplicate_count INTEGER NOT NULL DEFAULT 0 CHECK (duplicate_count >= 0),
  failure_category TEXT CHECK (
    failure_category IS NULL OR failure_category IN (
      'HANDLER_ERROR', 'NETWORK_ERROR', 'TIMEOUT', 'INVALID_PAYLOAD', 'UNKNOWN'
    )
  ),
  first_delivered_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_processed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  acknowledged_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_browser_event_ack_consumer UNIQUE (tenant_id, event_id, user_id, consumer_id)
);

CREATE INDEX IF NOT EXISTS idx_browser_event_acks_tenant_state
  ON browser_event_acks (tenant_id, ack_state, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_browser_event_acks_retention
  ON browser_event_acks (ack_state, acknowledged_at);
