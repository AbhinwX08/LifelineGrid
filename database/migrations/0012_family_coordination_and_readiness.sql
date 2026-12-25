-- =============================================================================
-- Migration 0012: Family Second-Referral Coordination & Notification Readiness
-- Reuses care_missions, mission_public_access_tokens, referral_requests,
-- clinician_profiles, notification_records, event_delivery_records.
-- Reversible via down/0012_down.sql. PGlite & PostgreSQL 16+ compatible.
-- =============================================================================

-- 1. Family-initiated second-referral requests (request for review ONLY —
--    never auto-cancels or replaces an accepted destination!)
CREATE TABLE IF NOT EXISTS family_referral_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  request_reference TEXT NOT NULL UNIQUE,
  care_mission_id UUID NOT NULL REFERENCES care_missions(id) ON DELETE RESTRICT,
  access_token_id UUID REFERENCES mission_public_access_tokens(id) ON DELETE SET NULL,
  original_referral_id UUID REFERENCES referral_requests(id) ON DELETE SET NULL,
  second_referral_id UUID REFERENCES referral_requests(id) ON DELETE SET NULL,
  reason_category TEXT NOT NULL CHECK (
    reason_category IN (
      'REQUEST_FOR_INDEPENDENT_REVIEW',
      'CONCERN_ABOUT_DESTINATION',
      'REQUEST_FOR_SPECIALIST_CAPABILITY',
      'FAMILY_REQUEST',
      'OTHER'
    )
  ),
  explanation TEXT,
  review_status TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK (
    review_status IN (
      'SUBMITTED',
      'UNDER_REVIEW',
      'ACKNOWLEDGED',
      'NEEDS_INFORMATION',
      'SECOND_REFERRAL_INITIATED',
      'DECLINED',
      'CLOSED'
    )
  ),
  reviewed_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  review_note TEXT,
  clinician_profile_id UUID REFERENCES clinician_profiles(id) ON DELETE SET NULL,
  clinician_review_status TEXT CHECK (
    clinician_review_status IS NULL OR clinician_review_status IN ('VERIFIED_REVIEWED', 'UNVERIFIED_BLOCKED')
  ),
  clinician_review_note TEXT,
  clinician_reviewed_at TIMESTAMPTZ,
  idempotency_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (care_mission_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_family_ref_req_mission
  ON family_referral_requests (care_mission_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_family_ref_req_tenant_status
  ON family_referral_requests (tenant_id, review_status, created_at DESC);

-- 2. Expand event_delivery_records statuses for truthful external notification readiness
ALTER TABLE event_delivery_records DROP CONSTRAINT IF EXISTS event_delivery_records_delivery_status_check;
ALTER TABLE event_delivery_records ADD CONSTRAINT event_delivery_records_delivery_status_check CHECK (
  delivery_status IN (
    'QUEUED',
    'PROCESSING',
    'SENT',
    'SENT_TO_PROVIDER',
    'DELIVERED',
    'FAILED',
    'RETRY_PENDING',
    'UNAVAILABLE'
  )
);

ALTER TABLE event_delivery_records
  ADD COLUMN IF NOT EXISTS provider_name TEXT,
  ADD COLUMN IF NOT EXISTS provider_message_ref TEXT;

-- 3. Optional caller consent timestamp on emergency_requests (intake privacy notice)
ALTER TABLE emergency_requests
  ADD COLUMN IF NOT EXISTS privacy_notice_accepted BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS intake_submission_state TEXT NOT NULL DEFAULT 'MISSION_CREATED' CHECK (
    intake_submission_state IN ('DRAFT', 'SUBMITTED', 'RECEIVED_BY_DISPATCH', 'MISSION_CREATED', 'UNABLE_TO_SUBMIT')
  );
