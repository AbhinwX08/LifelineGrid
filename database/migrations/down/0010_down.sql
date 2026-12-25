-- Reversible rollback for Migration 0010
DROP INDEX IF EXISTS uq_notifications_idempotency;
ALTER TABLE notification_records
  DROP COLUMN IF EXISTS idempotency_key;

DROP INDEX IF EXISTS uq_one_active_pending_referral_per_hospital;
DROP INDEX IF EXISTS idx_referral_requests_mission_seq;
DROP INDEX IF EXISTS idx_referral_requests_hospital_status;

ALTER TABLE referral_requests
  DROP COLUMN IF EXISTS arrived_at,
  DROP COLUMN IF EXISTS arrival_status,
  DROP COLUMN IF EXISTS superseded_by_referral_id,
  DROP COLUMN IF EXISTS cancellation_reason,
  DROP COLUMN IF EXISTS cancelled_at,
  DROP COLUMN IF EXISTS cancelled_by_user_id,
  DROP COLUMN IF EXISTS decline_explanation,
  DROP COLUMN IF EXISTS decline_reason_code,
  DROP COLUMN IF EXISTS declined_at,
  DROP COLUMN IF EXISTS declined_by_user_id,
  DROP COLUMN IF EXISTS receiving_instructions,
  DROP COLUMN IF EXISTS accepted_at,
  DROP COLUMN IF EXISTS accepted_by_user_id,
  DROP COLUMN IF EXISTS version_number,
  DROP COLUMN IF EXISTS expires_at,
  DROP COLUMN IF EXISTS capacity_confirmed_at,
  DROP COLUMN IF EXISTS capacity_confirmation_source,
  DROP COLUMN IF EXISTS capacity_confirmation_state,
  DROP COLUMN IF EXISTS eta_updated_at,
  DROP COLUMN IF EXISTS is_simulated_eta,
  DROP COLUMN IF EXISTS eta_source,
  DROP COLUMN IF EXISTS eta_max_seconds,
  DROP COLUMN IF EXISTS eta_min_seconds,
  DROP COLUMN IF EXISTS required_setup_tags,
  DROP COLUMN IF EXISTS incident_category_code,
  DROP COLUMN IF EXISTS assigned_ambulance_id,
  DROP COLUMN IF EXISTS receiving_hospital_id;

UPDATE referral_requests SET status = 'WITHDRAWN' WHERE status IN ('CANCELLED', 'SUPERSEDED');
UPDATE referral_requests SET status = 'PENDING' WHERE status = 'CAPACITY_UNCONFIRMED';
UPDATE referral_tokens SET token_state = 'WITHDRAWN' WHERE token_state IN ('CANCELLED', 'SUPERSEDED');
UPDATE referral_tokens SET token_state = 'PENDING' WHERE token_state = 'CAPACITY_UNCONFIRMED';
UPDATE referral_recipients SET recipient_status = 'WITHDRAWN' WHERE recipient_status IN ('CANCELLED', 'SUPERSEDED');
UPDATE referral_recipients SET recipient_status = 'PENDING' WHERE recipient_status = 'CAPACITY_UNCONFIRMED';

ALTER TABLE referral_requests DROP CONSTRAINT IF EXISTS referral_requests_status_check;
ALTER TABLE referral_requests ADD CONSTRAINT referral_requests_status_check CHECK (
  status IN (
    'DRAFT', 'SUBMITTED', 'PENDING', 'NEEDS_CLARIFICATION',
    'ACCEPTED', 'DECLINED', 'EXPIRED', 'WITHDRAWN', 'HANDOVER_ACKNOWLEDGED'
  )
);

ALTER TABLE referral_tokens DROP CONSTRAINT IF EXISTS referral_tokens_token_state_check;
ALTER TABLE referral_tokens ADD CONSTRAINT referral_tokens_token_state_check CHECK (
  token_state IN (
    'DRAFT', 'SUBMITTED', 'PENDING', 'NEEDS_CLARIFICATION',
    'ACCEPTED', 'DECLINED', 'EXPIRED', 'WITHDRAWN', 'HANDOVER_ACKNOWLEDGED'
  )
);

ALTER TABLE referral_recipients DROP CONSTRAINT IF EXISTS referral_recipients_recipient_status_check;
ALTER TABLE referral_recipients ADD CONSTRAINT referral_recipients_recipient_status_check CHECK (
  recipient_status IN (
    'DRAFT', 'SUBMITTED', 'PENDING', 'NEEDS_CLARIFICATION',
    'ACCEPTED', 'DECLINED', 'EXPIRED', 'WITHDRAWN', 'HANDOVER_ACKNOWLEDGED'
  )
);
