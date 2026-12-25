-- Reversible rollback for Migration 0012
ALTER TABLE emergency_requests
  DROP COLUMN IF EXISTS intake_submission_state,
  DROP COLUMN IF EXISTS privacy_notice_accepted;

ALTER TABLE event_delivery_records
  DROP COLUMN IF EXISTS provider_message_ref,
  DROP COLUMN IF EXISTS provider_name;

UPDATE event_delivery_records
SET delivery_status = 'FAILED'
WHERE delivery_status IN ('PROCESSING', 'SENT_TO_PROVIDER', 'RETRY_PENDING', 'UNAVAILABLE');

ALTER TABLE event_delivery_records DROP CONSTRAINT IF EXISTS event_delivery_records_delivery_status_check;
ALTER TABLE event_delivery_records ADD CONSTRAINT event_delivery_records_delivery_status_check CHECK (
  delivery_status IN ('QUEUED', 'SENT', 'DELIVERED', 'FAILED')
);

DROP INDEX IF EXISTS idx_family_ref_req_tenant_status;
DROP INDEX IF EXISTS idx_family_ref_req_mission;
DROP TABLE IF EXISTS family_referral_requests;
