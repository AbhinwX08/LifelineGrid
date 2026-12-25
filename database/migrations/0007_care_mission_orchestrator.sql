-- =============================================================================
-- Migration 0007: Care Mission Orchestrator & Emergency Intake Extensions
-- Extends existing Prompt 02 tables without duplicating Care Mission or events.
-- =============================================================================

-- 1. Expand care_missions.current_state to support the complete orchestrator lifecycle
--    while keeping all Prompt 02 seeded states valid.
ALTER TABLE care_missions DROP CONSTRAINT IF EXISTS care_missions_current_state_check;
ALTER TABLE care_missions ADD CONSTRAINT care_missions_current_state_check CHECK (
  current_state IN (
    'RECEIVED',
    'INTAKE_REVIEW',
    'AWAITING_RESOURCE_RECOMMENDATION',
    'AWAITING_DISPATCHER_DECISION',
    'ASSIGNMENT_PENDING',
    'CREATED',
    'ASSESSING',
    'RECOMMENDATION_READY',
    'ASSIGNED',
    'CREW_ACKNOWLEDGED',
    'EN_ROUTE_TO_PICKUP',
    'ARRIVED_AT_PICKUP',
    'PATIENT_PICKED_UP',
    'PATIENT_ONBOARD',
    'EN_ROUTE_TO_FACILITY',
    'FACILITY_COORDINATION_PENDING',
    'REFERRAL_PENDING',
    'FACILITY_ACCEPTED',
    'DESTINATION_ACCEPTED',
    'TRANSPORTING',
    'ARRIVED_AT_FACILITY',
    'AT_RECEIVING_FACILITY',
    'HANDOVER_PENDING',
    'HANDED_OVER',
    'HANDOVER_COMPLETE',
    'ESCALATED',
    'ESCALATED_NO_ELIGIBLE_RESOURCE',
    'UNRESOLVED',
    'CLOSED',
    'CANCELLED'
  )
);

-- Allow public/partner/dispatcher-assisted intake sources and callback/duplicate tracking
ALTER TABLE care_missions DROP CONSTRAINT IF EXISTS care_missions_source_check;
ALTER TABLE care_missions ADD CONSTRAINT care_missions_source_check CHECK (
  source IN (
    'PATIENT_PORTAL',
    'PUBLIC_SYNTHETIC_INTAKE',
    'CALL_CENTER',
    'DISPATCHER_ASSISTED',
    'PARTNER_API',
    'CLINICIAN_TRANSFER',
    'OFFLINE_RELAY',
    'SIMULATION'
  )
);

ALTER TABLE care_missions
  ALTER COLUMN created_by_user_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS callback_reference TEXT,
  ADD COLUMN IF NOT EXISTS duplicate_review_status TEXT NOT NULL DEFAULT 'NONE' CHECK (
    duplicate_review_status IN ('NONE', 'FLAGGED', 'REVIEWED_DISTINCT', 'REVIEWED_RELATED')
  ),
  ADD COLUMN IF NOT EXISTS reopened_from_closure BOOLEAN NOT NULL DEFAULT FALSE;

-- Allow emergency_requests from zero-friction public synthetic intake (no forced account)
ALTER TABLE emergency_requests
  ALTER COLUMN requester_user_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS callback_reference TEXT;

ALTER TABLE emergency_requests DROP CONSTRAINT IF EXISTS emergency_requests_request_source_check;
ALTER TABLE emergency_requests ADD CONSTRAINT emergency_requests_request_source_check CHECK (
  request_source IN (
    'PATIENT_PORTAL',
    'PUBLIC_SYNTHETIC_INTAKE',
    'CALL_CENTER',
    'DISPATCHER_ASSISTED',
    'PARTNER_API',
    'CLINICIAN_TRANSFER',
    'OFFLINE_RELAY',
    'SIMULATION'
  )
);

-- 2. Extend mission_events with tenant scoping, schema version, reason & correction link
--    (preserves existing append-only trigger trg_mission_events_append_only!)
ALTER TABLE mission_events
  ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES tenants(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS schema_version INTEGER NOT NULL DEFAULT 1 CHECK (schema_version >= 1),
  ADD COLUMN IF NOT EXISTS reason TEXT,
  ADD COLUMN IF NOT EXISTS corrects_event_id UUID REFERENCES mission_events(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS visibility_scope TEXT NOT NULL DEFAULT 'INTERNAL' CHECK (
    visibility_scope IN ('PUBLIC_STATUS', 'PATIENT_VISIBLE', 'CARE_TEAM', 'INTERNAL')
  );

-- Backfill tenant_id only when trigger is temporarily bypassed? Wait: append-only trigger blocks UPDATE!
-- Leave pre-0007 historical rows with NULL tenant_id safely (queries join care_missions.tenant_id).
CREATE INDEX IF NOT EXISTS idx_mission_events_timeline
  ON mission_events (care_mission_id, event_occurred_at ASC, received_at ASC);

-- 3. Mission Exceptions (Cases A–G)
CREATE TABLE IF NOT EXISTS mission_exceptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  care_mission_id UUID NOT NULL REFERENCES care_missions(id) ON DELETE RESTRICT,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  exception_type TEXT NOT NULL CHECK (
    exception_type IN (
      'INCOMPLETE_LOCATION',
      'NO_DISPATCHER_AVAILABLE',
      'NO_ELIGIBLE_AMBULANCE',
      'AMBULANCE_DECLINED',
      'HOSPITAL_DECLINED',
      'NETWORK_INTERRUPTION',
      'CONCURRENT_CONFLICT',
      'OTHER'
    )
  ),
  severity TEXT NOT NULL CHECK (severity IN ('INFO', 'WARNING', 'HIGH', 'CRITICAL')),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'ACKNOWLEDGED', 'RESOLVED')),
  summary TEXT NOT NULL,
  detail JSONB NOT NULL DEFAULT '{}'::JSONB,
  raised_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  resolved_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  resolution_note TEXT,
  raised_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_mission_exceptions_mission ON mission_exceptions (care_mission_id, status);

-- 4. Duplicate Incident Signals (flag for human review — NEVER auto-merge or suppress!)
CREATE TABLE IF NOT EXISTS mission_duplicate_signals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  care_mission_id UUID NOT NULL REFERENCES care_missions(id) ON DELETE CASCADE,
  candidate_mission_id UUID NOT NULL REFERENCES care_missions(id) ON DELETE CASCADE,
  matched_signals TEXT[] NOT NULL,
  detection_evidence JSONB NOT NULL DEFAULT '{}'::JSONB,
  review_status TEXT NOT NULL DEFAULT 'FLAGGED_FOR_REVIEW' CHECK (
    review_status IN ('FLAGGED_FOR_REVIEW', 'CONFIRMED_DISTINCT', 'LINKED_RELATED')
  ),
  reviewed_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  review_note TEXT,
  detected_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at TIMESTAMPTZ,
  CHECK (care_mission_id <> candidate_mission_id),
  UNIQUE (care_mission_id, candidate_mission_id)
);

-- 5. Transactional Outbox for Role-Scoped Real-Time SSE Delivery
CREATE TABLE IF NOT EXISTS mission_outbox_events (
  id BIGSERIAL PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  care_mission_id UUID NOT NULL REFERENCES care_missions(id) ON DELETE CASCADE,
  mission_event_id UUID REFERENCES mission_events(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  visibility_scope TEXT NOT NULL DEFAULT 'INTERNAL',
  payload JSONB NOT NULL DEFAULT '{}'::JSONB,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_mission_outbox_unpublished ON mission_outbox_events (published_at, created_at ASC);

-- 6. Revocable, Time-Limited Public Family / Caller Status Access Tokens (SHA-256 hash only)
CREATE TABLE IF NOT EXISTS mission_public_access_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  care_mission_id UUID NOT NULL REFERENCES care_missions(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  scope TEXT NOT NULL DEFAULT 'PUBLIC_STATUS_ONLY' CHECK (
    scope IN ('PUBLIC_STATUS_ONLY', 'FAMILY_PORTAL_LIMITED')
  ),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (expires_at > created_at)
);
CREATE INDEX IF NOT EXISTS idx_public_status_tokens_mission ON mission_public_access_tokens (care_mission_id);

-- 7. Configurable Emergency Fallback Contacts by Deployment Geography
CREATE TABLE IF NOT EXISTS emergency_contact_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  jurisdiction_code TEXT NOT NULL,
  service_number TEXT NOT NULL,
  service_label TEXT NOT NULL,
  availability_note TEXT NOT NULL,
  priority_order INTEGER NOT NULL DEFAULT 1,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (jurisdiction_code, service_number)
);
