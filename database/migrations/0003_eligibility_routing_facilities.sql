-- =============================================================================
-- Migration 0003: Eligibility & Assignment, Versioned Routes & Traffic,
--                 and Hospitals / Facilities / Capacity Observations
-- Domains F, G, H (PostgreSQL 16+ compatible; also runs on embedded PGlite)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Domain H (created before F/G so route_legs can reference hospitals)
-- Separates: static capability, reported availability, verified capacity,
-- and case-specific acceptance (stored in referral_decisions).
-- -----------------------------------------------------------------------------

CREATE TABLE hospital_service_zones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  zone_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  jurisdiction_code TEXT NOT NULL,
  boundary_geojson JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE hospitals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  organization_id UUID NOT NULL UNIQUE REFERENCES organizations(id) ON DELETE CASCADE,
  service_zone_id UUID NOT NULL REFERENCES hospital_service_zones(id) ON DELETE RESTRICT,
  facility_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  facility_type TEXT NOT NULL CHECK (
    facility_type IN ('TERTIARY_CENTER', 'GENERAL_HOSPITAL', 'TRAUMA_CENTER', 'COMMUNITY_HEALTH_CENTER', 'CLINIC')
  ),
  address_line TEXT NOT NULL,
  jurisdiction_code TEXT NOT NULL,
  latitude DOUBLE PRECISION CHECK (latitude IS NULL OR (latitude >= -90 AND latitude <= 90)),
  longitude DOUBLE PRECISION CHECK (longitude IS NULL OR (longitude >= -180 AND longitude <= 180)),
  operating_status TEXT NOT NULL CHECK (
    operating_status IN ('OPERATIONAL', 'LIMITED_DIVERSION', 'FULL_DIVERSION', 'CLOSED', 'UNKNOWN')
  ),
  affordability_band TEXT CHECK (
    affordability_band IS NULL OR affordability_band IN ('PUBLIC', 'LOW_COST', 'MODERATE', 'PREMIUM')
  ),
  info_source TEXT NOT NULL,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  last_updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_hospitals_zone_status ON hospitals (service_zone_id, operating_status);

CREATE TABLE hospital_departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
  department_code TEXT NOT NULL,
  display_name TEXT NOT NULL,
  is_static_capability_listed BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (hospital_id, department_code)
);

CREATE TABLE hospital_services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
  department_id UUID REFERENCES hospital_departments(id) ON DELETE SET NULL,
  service_code TEXT NOT NULL,
  service_name TEXT NOT NULL,
  service_status TEXT NOT NULL CHECK (service_status IN ('AVAILABLE', 'LIMITED', 'UNAVAILABLE', 'UNKNOWN')),
  UNIQUE (hospital_id, service_code)
);

CREATE TABLE facility_capabilities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
  department_id UUID REFERENCES hospital_departments(id) ON DELETE SET NULL,
  capability_code TEXT NOT NULL,
  capability_name TEXT NOT NULL,
  capability_category TEXT NOT NULL CHECK (
    capability_category IN ('EMERGENCY', 'GENERAL_MEDICINE', 'SURGICAL', 'CRITICAL_CARE', 'DIAGNOSTIC', 'SPECIALIST')
  ),
  verification_state TEXT NOT NULL CHECK (
    verification_state IN ('VERIFIED_CURRENT', 'REPORTED', 'STALE', 'UNKNOWN', 'SUSPENDED_OUT_OF_SERVICE')
  ),
  last_verified_at TIMESTAMPTZ,
  UNIQUE (hospital_id, capability_code)
);
CREATE INDEX idx_facility_capabilities_code ON facility_capabilities (capability_code, verification_state);

CREATE TABLE facility_capability_evidence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  capability_id UUID NOT NULL REFERENCES facility_capabilities(id) ON DELETE CASCADE,
  evidence_id UUID NOT NULL REFERENCES resource_evidence(id) ON DELETE RESTRICT,
  linked_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (capability_id, evidence_id)
);

CREATE TABLE facility_operating_hours (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
  department_id UUID REFERENCES hospital_departments(id) ON DELETE CASCADE,
  day_of_week SMALLINT NOT NULL CHECK (day_of_week >= 0 AND day_of_week <= 6),
  is_24_hours BOOLEAN NOT NULL DEFAULT TRUE,
  opens_at TIME,
  closes_at TIME
);

-- Time-sensitive capacity snapshots (separate from static capabilities!)
CREATE TABLE facility_capacity_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
  department_id UUID NOT NULL REFERENCES hospital_departments(id) ON DELETE CASCADE,
  total_beds INTEGER NOT NULL CHECK (total_beds >= 0),
  available_beds INTEGER NOT NULL CHECK (available_beds >= 0 AND available_beds <= total_beds),
  critical_care_beds_available INTEGER NOT NULL DEFAULT 0 CHECK (critical_care_beds_available >= 0),
  capacity_status TEXT NOT NULL CHECK (
    capacity_status IN ('OPEN', 'CONSTRAINED', 'DIVERTING', 'UNKNOWN')
  ),
  verification_state TEXT NOT NULL CHECK (
    verification_state IN ('VERIFIED_CURRENT', 'REPORTED', 'STALE', 'UNKNOWN', 'SUSPENDED_OUT_OF_SERVICE')
  ),
  source TEXT NOT NULL,
  reported_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  observed_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  UNIQUE (hospital_id, department_id, observed_at)
);
CREATE INDEX idx_facility_capacity_lookup ON facility_capacity_records (hospital_id, department_id, observed_at DESC);

CREATE TABLE facility_availability_observations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
  department_id UUID REFERENCES hospital_departments(id) ON DELETE CASCADE,
  observation_type TEXT NOT NULL CHECK (
    observation_type IN ('SELF_REPORTED', 'DISPATCH_VERIFIED', 'TIMEOUT_STALE', 'DIVERSION_NOTICE')
  ),
  reported_available_slots INTEGER CHECK (reported_available_slots IS NULL OR reported_available_slots >= 0),
  is_verified_current BOOLEAN NOT NULL DEFAULT FALSE,
  note TEXT,
  observed_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  observed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TIMESTAMPTZ
);

CREATE TABLE hospital_staff (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  department_id UUID REFERENCES hospital_departments(id) ON DELETE SET NULL,
  staff_role TEXT NOT NULL CHECK (
    staff_role IN ('RECEIVING_DESK', 'ED_COORDINATOR', 'DUTY_PHYSICIAN', 'FACILITY_ADMIN')
  ),
  can_decide_referrals BOOLEAN NOT NULL DEFAULT FALSE,
  can_acknowledge_handover BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
  UNIQUE (hospital_id, user_id)
);

-- -----------------------------------------------------------------------------
-- Domain F: Ambulance Eligibility-First & Human-Authorised Assignment
-- -----------------------------------------------------------------------------

CREATE TABLE eligibility_rule_sets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  rule_set_code TEXT NOT NULL UNIQUE,
  version_number INTEGER NOT NULL CHECK (version_number >= 1),
  description TEXT NOT NULL,
  rules_config JSONB NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE ambulance_recommendations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  care_mission_id UUID NOT NULL REFERENCES care_missions(id) ON DELETE CASCADE,
  rule_set_id UUID NOT NULL REFERENCES eligibility_rule_sets(id) ON DELETE RESTRICT,
  requested_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  eligible_count INTEGER NOT NULL DEFAULT 0 CHECK (eligible_count >= 0),
  excluded_count INTEGER NOT NULL DEFAULT 0 CHECK (excluded_count >= 0),
  has_no_eligible_resource BOOLEAN NOT NULL DEFAULT FALSE,
  escalation_required BOOLEAN NOT NULL DEFAULT FALSE,
  ranking_weights JSONB NOT NULL,
  explanation_summary TEXT NOT NULL,
  evaluated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_amb_recommendations_mission ON ambulance_recommendations (care_mission_id, evaluated_at DESC);

CREATE TABLE recommendation_candidates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recommendation_id UUID NOT NULL REFERENCES ambulance_recommendations(id) ON DELETE CASCADE,
  ambulance_id UUID NOT NULL REFERENCES ambulances(id) ON DELETE RESTRICT,
  is_eligible BOOLEAN NOT NULL,
  rank_position INTEGER CHECK (rank_position IS NULL OR rank_position >= 1),
  composite_score NUMERIC(8,4),
  road_eta_seconds INTEGER CHECK (road_eta_seconds IS NULL OR road_eta_seconds >= 0),
  eta_min_seconds INTEGER CHECK (eta_min_seconds IS NULL OR eta_min_seconds >= 0),
  eta_max_seconds INTEGER CHECK (eta_max_seconds IS NULL OR eta_max_seconds >= 0),
  distance_meters INTEGER CHECK (distance_meters IS NULL OR distance_meters >= 0),
  route_confidence TEXT CHECK (route_confidence IN ('HIGH', 'MEDIUM', 'LOW', 'UNKNOWN')),
  readiness_freshness_state TEXT NOT NULL,
  capability_fit_score NUMERIC(5,2),
  coverage_impact_level TEXT CHECK (coverage_impact_level IN ('NONE', 'LOW', 'MODERATE', 'HIGH')),
  recommendation_explanation TEXT,
  exclusion_reason TEXT,
  UNIQUE (recommendation_id, ambulance_id),
  CHECK (is_eligible = TRUE OR rank_position IS NULL),
  CHECK (is_eligible = TRUE OR exclusion_reason IS NOT NULL)
);

CREATE TABLE eligibility_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recommendation_candidate_id UUID NOT NULL UNIQUE REFERENCES recommendation_candidates(id) ON DELETE CASCADE,
  all_mandatory_gates_passed BOOLEAN NOT NULL,
  failed_gate_codes TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  warning_codes TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  evaluated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE eligibility_rule_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  eligibility_result_id UUID NOT NULL REFERENCES eligibility_results(id) ON DELETE CASCADE,
  gate_code TEXT NOT NULL CHECK (
    gate_code IN (
      'AUTHORIZED_OPERATOR',
      'SERVICE_AREA_MATCH',
      'VEHICLE_CATEGORY_MATCH',
      'CREW_DUTY_READY',
      'REQUIRED_EQUIPMENT',
      'OPERATIONAL_STATE_AVAILABLE',
      'EVIDENCE_FRESHNESS',
      'SERVICE_CAPABILITY_MATCH'
    )
  ),
  is_mandatory BOOLEAN NOT NULL DEFAULT TRUE,
  passed BOOLEAN NOT NULL,
  observed_value TEXT,
  expected_value TEXT,
  detail TEXT NOT NULL
);

CREATE TABLE assignment_decline_reasons (
  code TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('FLEET', 'CREW', 'EQUIPMENT', 'SAFETY', 'TRAFFIC', 'OTHER')),
  counts_toward_pattern_review BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE ambulance_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  care_mission_id UUID NOT NULL REFERENCES care_missions(id) ON DELETE RESTRICT,
  ambulance_id UUID NOT NULL REFERENCES ambulances(id) ON DELETE RESTRICT,
  recommendation_id UUID REFERENCES ambulance_recommendations(id) ON DELETE SET NULL,
  recommended_ambulance_id UUID REFERENCES ambulances(id) ON DELETE SET NULL,
  decided_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT, -- Human dispatcher authority required!
  assignment_status TEXT NOT NULL CHECK (
    assignment_status IN (
      'OFFERED',
      'ACCEPTED',
      'EN_ROUTE_TO_PICKUP',
      'AT_PICKUP',
      'TRANSPORTING',
      'AT_HOSPITAL',
      'COMPLETED',
      'DECLINED',
      'CANCELLED'
    )
  ),
  is_override BOOLEAN NOT NULL DEFAULT FALSE,
  override_reason TEXT,
  decline_reason_code TEXT REFERENCES assignment_decline_reasons(code),
  decline_note TEXT,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  acknowledged_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  CHECK (is_override = FALSE OR (override_reason IS NOT NULL AND length(trim(override_reason)) > 0)),
  CHECK (assignment_status <> 'DECLINED' OR decline_reason_code IS NOT NULL)
);

-- Critical Concurrency & Exclusivity Guards:
CREATE UNIQUE INDEX uq_one_active_assignment_per_mission
  ON ambulance_assignments (care_mission_id)
  WHERE assignment_status IN ('OFFERED', 'ACCEPTED', 'EN_ROUTE_TO_PICKUP', 'AT_PICKUP', 'TRANSPORTING', 'AT_HOSPITAL');

CREATE UNIQUE INDEX uq_one_active_assignment_per_ambulance
  ON ambulance_assignments (ambulance_id)
  WHERE assignment_status IN ('OFFERED', 'ACCEPTED', 'EN_ROUTE_TO_PICKUP', 'AT_PICKUP', 'TRANSPORTING', 'AT_HOSPITAL');

CREATE INDEX idx_assignments_mission ON ambulance_assignments (care_mission_id, assigned_at DESC);
CREATE INDEX idx_assignments_ambulance ON ambulance_assignments (ambulance_id, assigned_at DESC);

CREATE TABLE assignment_decisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id UUID NOT NULL REFERENCES ambulance_assignments(id) ON DELETE CASCADE,
  actor_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  decision_type TEXT NOT NULL CHECK (
    decision_type IN ('DISPATCHER_ASSIGNED', 'CREW_ACCEPTED', 'CREW_DECLINED', 'DISPATCHER_CANCELLED', 'OVERRIDDEN')
  ),
  decline_reason_code TEXT REFERENCES assignment_decline_reasons(code),
  note TEXT,
  decided_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (decision_type <> 'CREW_DECLINED' OR decline_reason_code IS NOT NULL)
);

CREATE TABLE assignment_override_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id UUID NOT NULL REFERENCES ambulance_assignments(id) ON DELETE CASCADE,
  recommended_ambulance_id UUID REFERENCES ambulances(id) ON DELETE SET NULL,
  selected_ambulance_id UUID NOT NULL REFERENCES ambulances(id) ON DELETE RESTRICT,
  dispatcher_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  override_reason TEXT NOT NULL,
  overridden_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE coverage_impact_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recommendation_id UUID NOT NULL REFERENCES ambulance_recommendations(id) ON DELETE CASCADE,
  ambulance_id UUID NOT NULL REFERENCES ambulances(id) ON DELETE RESTRICT,
  service_zone_id UUID NOT NULL REFERENCES ambulance_service_zones(id) ON DELETE RESTRICT,
  available_units_before INTEGER NOT NULL CHECK (available_units_before >= 0),
  available_units_after INTEGER NOT NULL CHECK (available_units_after >= 0),
  min_recommended_units INTEGER NOT NULL CHECK (min_recommended_units >= 0),
  severity TEXT NOT NULL CHECK (severity IN ('NONE', 'ADVISORY', 'WARNING', 'CRITICAL_GAP')),
  warning_message TEXT NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- -----------------------------------------------------------------------------
-- Domain G: Versioned Two-Leg Routes, Traffic & Priority Requests
-- No direct traffic-signal control — requests & recorded responses only.
-- -----------------------------------------------------------------------------

CREATE TABLE route_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  care_mission_id UUID NOT NULL REFERENCES care_missions(id) ON DELETE CASCADE,
  ambulance_assignment_id UUID REFERENCES ambulance_assignments(id) ON DELETE SET NULL,
  plan_code TEXT NOT NULL UNIQUE,
  active_version_number INTEGER NOT NULL DEFAULT 1 CHECK (active_version_number >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE route_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  route_plan_id UUID NOT NULL REFERENCES route_plans(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL CHECK (version_number >= 1),
  routing_provider TEXT NOT NULL,
  data_source TEXT NOT NULL,
  confidence TEXT NOT NULL CHECK (confidence IN ('HIGH', 'MEDIUM', 'LOW', 'UNKNOWN')),
  is_simulated BOOLEAN NOT NULL DEFAULT TRUE,
  change_reason TEXT,
  calculated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (route_plan_id, version_number)
);

CREATE TABLE route_legs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  route_version_id UUID NOT NULL REFERENCES route_versions(id) ON DELETE CASCADE,
  leg_sequence SMALLINT NOT NULL CHECK (leg_sequence IN (1, 2)),
  leg_type TEXT NOT NULL CHECK (leg_type IN ('AMBULANCE_TO_PICKUP', 'PICKUP_TO_HOSPITAL')),
  origin_label TEXT NOT NULL,
  origin_lat DOUBLE PRECISION,
  origin_lng DOUBLE PRECISION,
  destination_label TEXT NOT NULL,
  destination_lat DOUBLE PRECISION,
  destination_lng DOUBLE PRECISION,
  destination_hospital_id UUID REFERENCES hospitals(id) ON DELETE SET NULL,
  geometry_geojson JSONB,
  distance_meters INTEGER CHECK (distance_meters IS NULL OR distance_meters >= 0),
  estimated_duration_seconds INTEGER CHECK (estimated_duration_seconds IS NULL OR estimated_duration_seconds >= 0),
  eta_min_seconds INTEGER CHECK (eta_min_seconds IS NULL OR eta_min_seconds >= 0),
  eta_max_seconds INTEGER CHECK (eta_max_seconds IS NULL OR eta_max_seconds >= 0),
  confidence TEXT NOT NULL CHECK (confidence IN ('HIGH', 'MEDIUM', 'LOW', 'UNKNOWN')),
  is_simulated BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (route_version_id, leg_sequence)
);

CREATE TABLE route_waypoints (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  route_leg_id UUID NOT NULL REFERENCES route_legs(id) ON DELETE CASCADE,
  sequence_order INTEGER NOT NULL CHECK (sequence_order >= 0),
  label TEXT,
  latitude DOUBLE PRECISION NOT NULL CHECK (latitude >= -90 AND latitude <= 90),
  longitude DOUBLE PRECISION NOT NULL CHECK (longitude >= -180 AND longitude <= 180),
  UNIQUE (route_leg_id, sequence_order)
);

CREATE TABLE route_alternatives (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  route_leg_id UUID NOT NULL REFERENCES route_legs(id) ON DELETE CASCADE,
  alternative_label TEXT NOT NULL,
  geometry_geojson JSONB,
  distance_meters INTEGER NOT NULL CHECK (distance_meters >= 0),
  estimated_duration_seconds INTEGER NOT NULL CHECK (estimated_duration_seconds >= 0),
  traffic_delay_seconds INTEGER NOT NULL DEFAULT 0 CHECK (traffic_delay_seconds >= 0),
  is_selected BOOLEAN NOT NULL DEFAULT FALSE,
  comparison_note TEXT
);

CREATE TABLE route_events (
  id BIGSERIAL PRIMARY KEY,
  route_plan_id UUID NOT NULL REFERENCES route_plans(id) ON DELETE CASCADE,
  route_version_id UUID REFERENCES route_versions(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL CHECK (
    event_type IN ('CALCULATED', 'REROUTED', 'TRAFFIC_DELAY_DETECTED', 'DESTINATION_CHANGED', 'MANUAL_OVERRIDE')
  ),
  detail TEXT NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE traffic_observations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  jurisdiction_code TEXT NOT NULL,
  corridor_label TEXT NOT NULL,
  congestion_level TEXT NOT NULL CHECK (congestion_level IN ('CLEAR', 'LIGHT', 'MODERATE', 'HEAVY', 'BLOCKED')),
  delay_multiplier NUMERIC(4,2) NOT NULL DEFAULT 1.00 CHECK (delay_multiplier >= 1.00),
  source TEXT NOT NULL,
  is_simulated BOOLEAN NOT NULL DEFAULT TRUE,
  observed_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ
);

CREATE TABLE traffic_priority_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  care_mission_id UUID NOT NULL REFERENCES care_missions(id) ON DELETE CASCADE,
  route_leg_id UUID REFERENCES route_legs(id) ON DELETE SET NULL,
  requesting_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  intended_recipient_authority TEXT NOT NULL,
  reference_identifier TEXT NOT NULL UNIQUE,
  corridor_summary TEXT NOT NULL,
  reason TEXT NOT NULL,
  approval_state TEXT NOT NULL CHECK (
    approval_state IN ('REQUESTED', 'ACKNOWLEDGED', 'APPROVED', 'DENIED', 'EXPIRED', 'CANCELLED')
  ),
  requested_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE traffic_priority_responses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  priority_request_id UUID NOT NULL REFERENCES traffic_priority_requests(id) ON DELETE CASCADE,
  responding_authority TEXT NOT NULL,
  response_state TEXT NOT NULL CHECK (response_state IN ('ACKNOWLEDGED', 'APPROVED', 'DENIED', 'NO_RESPONSE')),
  reason TEXT,
  reference_identifier TEXT,
  responded_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
