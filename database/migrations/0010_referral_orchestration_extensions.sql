-- =============================================================================
-- Migration 0010: Hospital Acceptance & Closed-Loop Referral Orchestration
-- Extends existing Prompt 02 Domain H/J/K tables cleanly (zero duplicate tables!).
-- Reversible via down/0010_down.sql. PGlite & PostgreSQL 16+ compatible.
-- =============================================================================

-- 1. Expand referral status CHECKs to include CAPACITY_UNCONFIRMED, CANCELLED, SUPERSEDED
ALTER TABLE referral_requests DROP CONSTRAINT IF EXISTS referral_requests_status_check;
ALTER TABLE referral_requests ADD CONSTRAINT referral_requests_status_check CHECK (
  status IN (
    'DRAFT',
    'SUBMITTED',
    'PENDING',
    'NEEDS_CLARIFICATION',
    'CAPACITY_UNCONFIRMED',
    'ACCEPTED',
    'DECLINED',
    'CANCELLED',
    'EXPIRED',
    'SUPERSEDED',
    'WITHDRAWN',
    'HANDOVER_ACKNOWLEDGED'
  )
);

ALTER TABLE referral_tokens DROP CONSTRAINT IF EXISTS referral_tokens_token_state_check;
ALTER TABLE referral_tokens ADD CONSTRAINT referral_tokens_token_state_check CHECK (
  token_state IN (
    'DRAFT',
    'SUBMITTED',
    'PENDING',
    'NEEDS_CLARIFICATION',
    'CAPACITY_UNCONFIRMED',
    'ACCEPTED',
    'DECLINED',
    'CANCELLED',
    'EXPIRED',
    'SUPERSEDED',
    'WITHDRAWN',
    'HANDOVER_ACKNOWLEDGED'
  )
);

ALTER TABLE referral_recipients DROP CONSTRAINT IF EXISTS referral_recipients_recipient_status_check;
ALTER TABLE referral_recipients ADD CONSTRAINT referral_recipients_recipient_status_check CHECK (
  recipient_status IN (
    'DRAFT',
    'SUBMITTED',
    'PENDING',
    'NEEDS_CLARIFICATION',
    'CAPACITY_UNCONFIRMED',
    'ACCEPTED',
    'DECLINED',
    'CANCELLED',
    'EXPIRED',
    'SUPERSEDED',
    'WITHDRAWN',
    'HANDOVER_ACKNOWLEDGED'
  )
);

-- 2. Extend referral_requests with operational coordination, ETA source,
--    separate capacity confirmation state, expiry, version locking & attribution.
ALTER TABLE referral_requests
  ADD COLUMN IF NOT EXISTS receiving_hospital_id UUID REFERENCES hospitals(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS assigned_ambulance_id UUID REFERENCES ambulances(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS incident_category_code TEXT,
  ADD COLUMN IF NOT EXISTS required_setup_tags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS eta_min_seconds INTEGER CHECK (eta_min_seconds IS NULL OR eta_min_seconds >= 0),
  ADD COLUMN IF NOT EXISTS eta_max_seconds INTEGER CHECK (eta_max_seconds IS NULL OR eta_max_seconds >= 0),
  ADD COLUMN IF NOT EXISTS eta_source TEXT,
  ADD COLUMN IF NOT EXISTS is_simulated_eta BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS eta_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS capacity_confirmation_state TEXT NOT NULL DEFAULT 'UNCONFIRMED' CHECK (
    capacity_confirmation_state IN ('UNCONFIRMED', 'CONFIRMED_AVAILABLE', 'CONSTRAINED', 'DIVERTING')
  ),
  ADD COLUMN IF NOT EXISTS capacity_confirmation_source TEXT,
  ADD COLUMN IF NOT EXISTS capacity_confirmed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS version_number INTEGER NOT NULL DEFAULT 1 CHECK (version_number >= 1),
  ADD COLUMN IF NOT EXISTS accepted_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS accepted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS receiving_instructions TEXT,
  ADD COLUMN IF NOT EXISTS declined_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS declined_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS decline_reason_code TEXT REFERENCES referral_rejection_reasons(code),
  ADD COLUMN IF NOT EXISTS decline_explanation TEXT,
  ADD COLUMN IF NOT EXISTS cancelled_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancellation_reason TEXT,
  ADD COLUMN IF NOT EXISTS superseded_by_referral_id UUID REFERENCES referral_requests(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS arrival_status TEXT NOT NULL DEFAULT 'NOT_DISPATCHED' CHECK (
    arrival_status IN ('NOT_DISPATCHED', 'EN_ROUTE', 'ETA_UPDATED', 'ARRIVED', 'HANDOVER_INITIATED', 'HANDOVER_COMPLETED')
  ),
  ADD COLUMN IF NOT EXISTS arrived_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_referral_requests_hospital_status
  ON referral_requests (receiving_hospital_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_referral_requests_mission_seq
  ON referral_requests (care_mission_id, attempt_sequence DESC);

-- Prevent duplicate active PENDING/NEEDS_CLARIFICATION/CAPACITY_UNCONFIRMED referrals to the same hospital on one mission
CREATE UNIQUE INDEX IF NOT EXISTS uq_one_active_pending_referral_per_hospital
  ON referral_requests (care_mission_id, receiving_hospital_id)
  WHERE status IN ('PENDING', 'NEEDS_CLARIFICATION', 'CAPACITY_UNCONFIRMED');

-- 3. Idempotency protection for closed-loop in-app notification delivery
ALTER TABLE notification_records
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_notifications_idempotency
  ON notification_records (tenant_id, recipient_user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
