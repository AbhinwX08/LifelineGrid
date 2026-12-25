-- Reversible rollback for Migration 0011
DROP INDEX IF EXISTS idx_referral_handover_mission;

ALTER TABLE referral_handover_records
  DROP COLUMN IF EXISTS outstanding_issue,
  DROP COLUMN IF EXISTS completed_at,
  DROP COLUMN IF EXISTS acknowledged_at,
  DROP COLUMN IF EXISTS initiated_at,
  DROP COLUMN IF EXISTS initiated_by_user_id,
  DROP COLUMN IF EXISTS sending_ambulance_id,
  DROP COLUMN IF EXISTS handover_reference;

DELETE FROM referral_handover_records WHERE acknowledged_by_user_id IS NULL;
UPDATE referral_handover_records SET handover_status = 'ACKNOWLEDGED' WHERE handover_status IN ('HANDOVER_IN_PROGRESS', 'HANDOVER_COMPLETED');

ALTER TABLE referral_handover_records DROP CONSTRAINT IF EXISTS referral_handover_records_check;
ALTER TABLE referral_handover_records ADD CONSTRAINT referral_handover_records_check CHECK (
  (handover_status = 'ACKNOWLEDGED' AND referral_request_id IS NOT NULL AND referral_token_id IS NOT NULL)
  OR (handover_status = 'EXCEPTION_HANDOVER' AND exception_reason IS NOT NULL AND length(trim(exception_reason)) > 0)
);

ALTER TABLE referral_handover_records DROP CONSTRAINT IF EXISTS referral_handover_records_handover_status_check;
ALTER TABLE referral_handover_records ADD CONSTRAINT referral_handover_records_handover_status_check CHECK (
  handover_status IN ('ACKNOWLEDGED', 'EXCEPTION_HANDOVER')
);

ALTER TABLE referral_handover_records
  ALTER COLUMN acknowledged_by_user_id SET NOT NULL;

ALTER TABLE mission_events
  DROP COLUMN IF EXISTS evidence_reference,
  DROP COLUMN IF EXISTS new_state,
  DROP COLUMN IF EXISTS previous_state;

ALTER TABLE care_missions
  DROP COLUMN IF EXISTS destination_change_pending_referral_id,
  DROP COLUMN IF EXISTS active_escalation_at,
  DROP COLUMN IF EXISTS active_escalation_category,
  DROP COLUMN IF EXISTS has_active_escalation,
  DROP COLUMN IF EXISTS last_location_updated_at,
  DROP COLUMN IF EXISTS latest_eta_updated_at,
  DROP COLUMN IF EXISTS latest_eta_is_simulated,
  DROP COLUMN IF EXISTS latest_eta_source,
  DROP COLUMN IF EXISTS latest_eta_max_seconds,
  DROP COLUMN IF EXISTS latest_eta_min_seconds;

UPDATE care_missions SET current_state = 'CLOSED' WHERE current_state = 'MISSION_COMPLETED';
UPDATE care_missions SET current_state = 'CANCELLED' WHERE current_state = 'MISSION_CANCELLED';
UPDATE care_missions SET current_state = 'ESCALATED' WHERE current_state IN ('MISSION_ESCALATED', 'NO_ELIGIBLE_RESOURCE', 'ALLOCATION_FAILED', 'CREW_UNAVAILABLE');
UPDATE care_missions SET current_state = 'HANDOVER_COMPLETE' WHERE current_state = 'HANDOVER_COMPLETED';
UPDATE care_missions SET current_state = 'HANDOVER_PENDING' WHERE current_state = 'HANDOVER_IN_PROGRESS';
UPDATE care_missions SET current_state = 'ARRIVED_AT_FACILITY' WHERE current_state = 'ARRIVED_AT_HOSPITAL';
UPDATE care_missions SET current_state = 'EN_ROUTE_TO_FACILITY' WHERE current_state = 'EN_ROUTE_TO_HOSPITAL';
UPDATE care_missions SET current_state = 'PATIENT_ONBOARD' WHERE current_state IN ('PATIENT_CONTACT_CONFIRMED', 'TRANSPORT_DECISION_RECORDED');
UPDATE care_missions SET current_state = 'ARRIVED_AT_PICKUP' WHERE current_state = 'ON_SCENE';
UPDATE care_missions SET current_state = 'EN_ROUTE_TO_PICKUP' WHERE current_state = 'EN_ROUTE_TO_PATIENT';
UPDATE care_missions SET current_state = 'ASSIGNED' WHERE current_state = 'RESOURCE_ASSIGNED';
UPDATE care_missions SET current_state = 'RECOMMENDATION_READY' WHERE current_state = 'RESOURCE_RECOMMENDED';
UPDATE care_missions SET current_state = 'AWAITING_RESOURCE_RECOMMENDATION' WHERE current_state = 'AWAITING_ALLOCATION';
UPDATE care_missions SET current_state = 'FACILITY_COORDINATION_PENDING' WHERE current_state = 'DESTINATION_CHANGE_PENDING';

ALTER TABLE care_missions DROP CONSTRAINT IF EXISTS care_missions_current_state_check;
ALTER TABLE care_missions ADD CONSTRAINT care_missions_current_state_check CHECK (
  current_state IN (
    'RECEIVED', 'INTAKE_REVIEW', 'AWAITING_RESOURCE_RECOMMENDATION',
    'AWAITING_DISPATCHER_DECISION', 'ASSIGNMENT_PENDING', 'CREATED',
    'ASSESSING', 'RECOMMENDATION_READY', 'ASSIGNED', 'CREW_ACKNOWLEDGED',
    'EN_ROUTE_TO_PICKUP', 'ARRIVED_AT_PICKUP', 'PATIENT_PICKED_UP',
    'PATIENT_ONBOARD', 'EN_ROUTE_TO_FACILITY', 'FACILITY_COORDINATION_PENDING',
    'REFERRAL_PENDING', 'FACILITY_ACCEPTED', 'DESTINATION_ACCEPTED',
    'TRANSPORTING', 'ARRIVED_AT_FACILITY', 'AT_RECEIVING_FACILITY',
    'HANDOVER_PENDING', 'HANDED_OVER', 'HANDOVER_COMPLETE',
    'ESCALATED', 'ESCALATED_NO_ELIGIBLE_RESOURCE', 'UNRESOLVED',
    'CLOSED', 'CANCELLED'
  )
);
