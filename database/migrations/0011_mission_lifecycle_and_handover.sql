-- =============================================================================
-- Migration 0011: Mission Lifecycle, ETA Truth, Escalations & Auditable Handover
-- Extends existing Prompt 02/04/07 tables cleanly (ZERO duplicate tables!).
-- Reversible via down/0011_down.sql. PGlite & PostgreSQL 16+ compatible.
-- =============================================================================

-- 1. Expand care_missions.current_state to support canonical Prompt 08 lifecycle stages
--    while keeping all Prompt 02–07 historical states valid.
ALTER TABLE care_missions DROP CONSTRAINT IF EXISTS care_missions_current_state_check;
ALTER TABLE care_missions ADD CONSTRAINT care_missions_current_state_check CHECK (
  current_state IN (
    -- Prompt 02–07 preserved states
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
    'CANCELLED',
    -- Prompt 08 canonical lifecycle & exception states
    'AWAITING_ALLOCATION',
    'RESOURCE_RECOMMENDED',
    'RESOURCE_ASSIGNED',
    'EN_ROUTE_TO_PATIENT',
    'ON_SCENE',
    'PATIENT_CONTACT_CONFIRMED',
    'TRANSPORT_DECISION_RECORDED',
    'EN_ROUTE_TO_HOSPITAL',
    'ARRIVED_AT_HOSPITAL',
    'HANDOVER_IN_PROGRESS',
    'HANDOVER_COMPLETED',
    'MISSION_COMPLETED',
    'NO_ELIGIBLE_RESOURCE',
    'ALLOCATION_FAILED',
    'CREW_UNAVAILABLE',
    'MISSION_CANCELLED',
    'MISSION_ESCALATED',
    'DESTINATION_CHANGE_PENDING'
  )
);

-- 2. Add ETA provenance, active escalation flags, and destination-change pointer to care_missions
ALTER TABLE care_missions
  ADD COLUMN IF NOT EXISTS latest_eta_min_seconds INTEGER CHECK (latest_eta_min_seconds IS NULL OR latest_eta_min_seconds >= 0),
  ADD COLUMN IF NOT EXISTS latest_eta_max_seconds INTEGER CHECK (latest_eta_max_seconds IS NULL OR latest_eta_max_seconds >= 0),
  ADD COLUMN IF NOT EXISTS latest_eta_source TEXT CHECK (
    latest_eta_source IS NULL OR latest_eta_source IN (
      'SIMULATED_HAVERSINE_FALLBACK',
      'MANUAL_CREW_UPDATE',
      'VERIFIED_ROUTING_PROVIDER',
      'UNAVAILABLE'
    )
  ),
  ADD COLUMN IF NOT EXISTS latest_eta_is_simulated BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS latest_eta_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_location_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS has_active_escalation BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS active_escalation_category TEXT,
  ADD COLUMN IF NOT EXISTS active_escalation_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS destination_change_pending_referral_id UUID REFERENCES referral_requests(id) ON DELETE SET NULL;

-- 3. Add structured state-transition provenance columns to append-only mission_events
ALTER TABLE mission_events
  ADD COLUMN IF NOT EXISTS previous_state TEXT,
  ADD COLUMN IF NOT EXISTS new_state TEXT,
  ADD COLUMN IF NOT EXISTS evidence_reference TEXT;

-- 4. Extend existing referral_handover_records to distinguish:
--    HANDOVER_IN_PROGRESS (initiated by crew) -> ACKNOWLEDGED -> HANDOVER_COMPLETED (explicit hospital ack)
ALTER TABLE referral_handover_records
  ALTER COLUMN acknowledged_by_user_id DROP NOT NULL;

ALTER TABLE referral_handover_records DROP CONSTRAINT IF EXISTS referral_handover_records_handover_status_check;
ALTER TABLE referral_handover_records ADD CONSTRAINT referral_handover_records_handover_status_check CHECK (
  handover_status IN (
    'HANDOVER_IN_PROGRESS',
    'ACKNOWLEDGED',
    'HANDOVER_COMPLETED',
    'EXCEPTION_HANDOVER'
  )
);

ALTER TABLE referral_handover_records DROP CONSTRAINT IF EXISTS referral_handover_records_check;
ALTER TABLE referral_handover_records ADD CONSTRAINT referral_handover_records_check CHECK (
  (handover_status IN ('HANDOVER_IN_PROGRESS', 'ACKNOWLEDGED', 'HANDOVER_COMPLETED') AND referral_request_id IS NOT NULL)
  OR (handover_status = 'EXCEPTION_HANDOVER' AND exception_reason IS NOT NULL AND length(trim(exception_reason)) > 0)
);

ALTER TABLE referral_handover_records
  ADD COLUMN IF NOT EXISTS handover_reference TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS sending_ambulance_id UUID REFERENCES ambulances(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS initiated_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS initiated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS acknowledged_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS outstanding_issue TEXT;

CREATE INDEX IF NOT EXISTS idx_referral_handover_mission
  ON referral_handover_records (care_mission_id, handed_over_at DESC);
