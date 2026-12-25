-- Reversible rollback for Migration 0008 (development/test only)
ALTER TABLE resource_evidence
  DROP COLUMN IF EXISTS rejection_reason,
  DROP COLUMN IF EXISTS review_decision,
  DROP COLUMN IF EXISTS corrects_evidence_id,
  DROP COLUMN IF EXISTS submitted_by_user_id;

ALTER TABLE referral_requests
  DROP COLUMN IF EXISTS re_referral_reason_explained,
  DROP COLUMN IF EXISTS is_re_referral;

ALTER TABLE referral_handover_records
  DROP COLUMN IF EXISTS mismatch_reason,
  DROP COLUMN IF EXISTS referral_match_verified;

DROP TABLE IF EXISTS operational_issues CASCADE;
DROP TABLE IF EXISTS shift_readiness_checks CASCADE;

ALTER TABLE crew_shift_records
  DROP COLUMN IF EXISTS shift_status,
  DROP COLUMN IF EXISTS next_checkin_due,
  DROP COLUMN IF EXISTS last_checkin_at,
  DROP COLUMN IF EXISTS checkin_status,
  DROP COLUMN IF EXISTS assigned_supervisor_id;

DROP TABLE IF EXISTS trustnet_passports CASCADE;
