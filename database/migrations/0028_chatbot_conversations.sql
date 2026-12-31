-- =============================================================================
-- Migration 0028: Persistent Multi-Turn Chatbot Conversations (Isolated per Role & User)
-- Additive only — preserves all existing tables, views, and Care Mission records.
-- Compatible with PostgreSQL 16+ and embedded PGlite.
-- =============================================================================

CREATE TABLE chatbot_conversations (
  conversation_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  assistant_id TEXT NOT NULL CHECK (
    assistant_id IN (
      'AST_PATIENT',
      'AST_DISPATCHER',
      'AST_AMBULANCE',
      'AST_HOSPITAL',
      'AST_CLINICIAN',
      'AST_ADMIN'
    )
  ),
  dashboard_id TEXT NOT NULL CHECK (
    dashboard_id IN ('PATIENT', 'DISPATCHER', 'AMBULANCE', 'HOSPITAL', 'CLINICIAN', 'ADMIN')
  ),
  title TEXT NOT NULL DEFAULT 'New conversation',
  summary_text TEXT,
  active_topic TEXT,
  language_code TEXT NOT NULL DEFAULT 'en' CHECK (language_code IN ('en', 'hi', 'pa')),
  message_count INTEGER NOT NULL DEFAULT 0 CHECK (message_count >= 0),
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_message_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_chatbot_conv_owner_assistant
  ON chatbot_conversations (tenant_id, user_id, assistant_id, last_message_at DESC);

CREATE TABLE chatbot_messages (
  message_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES chatbot_conversations(conversation_id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  assistant_id TEXT NOT NULL CHECK (
    assistant_id IN (
      'AST_PATIENT',
      'AST_DISPATCHER',
      'AST_AMBULANCE',
      'AST_HOSPITAL',
      'AST_CLINICIAN',
      'AST_ADMIN'
    )
  ),
  client_request_id TEXT,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL,
  intent TEXT,
  uncertainty TEXT CHECK (
    uncertainty IS NULL OR uncertainty IN ('HIGH_MATCH', 'MODERATE_MATCH', 'LOW_CONFIDENCE', 'NO_MATCH', 'POLICY_REFUSAL')
  ),
  grounded BOOLEAN,
  citations_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  safety_note TEXT,
  provider_id TEXT,
  model_id TEXT,
  dataset_version TEXT,
  retrieval_ms INTEGER CHECK (retrieval_ms IS NULL OR retrieval_ms >= 0),
  total_ms INTEGER CHECK (total_ms IS NULL OR total_ms >= 0),
  token_usage_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_chatbot_msg_conversation_created
  ON chatbot_messages (conversation_id, created_at ASC);

CREATE UNIQUE INDEX idx_chatbot_msg_idempotent_req
  ON chatbot_messages (conversation_id, role, client_request_id)
  WHERE client_request_id IS NOT NULL;
