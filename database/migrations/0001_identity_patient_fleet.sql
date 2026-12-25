-- =============================================================================
-- Migration 0001: Identity, Organization, Patient Intake & Ambulance Fleet
-- Domains A, B, C (PostgreSQL 16+ compatible; also runs on embedded PGlite)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Domain A: Identity, Multi-Tenancy & Organizations
-- -----------------------------------------------------------------------------

CREATE TABLE tenants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  jurisdiction_code TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'ARCHIVED')),
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  org_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  organization_type TEXT NOT NULL CHECK (
    organization_type IN (
      'AMBULANCE_OPERATOR',
      'HOSPITAL',
      'COORDINATION_CENTER',
      'PLATFORM_ADMIN'
    )
  ),
  jurisdiction_code TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'UNDER_REVIEW', 'SUSPENDED', 'INACTIVE')),
  contact_reference TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_organizations_tenant_type ON organizations (tenant_id, organization_type);

CREATE TABLE roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE CHECK (
    code IN ('PATIENT', 'DISPATCHER', 'AMBULANCE_CREW', 'HOSPITAL', 'CLINICIAN', 'ADMIN')
  ),
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  dashboard_scope TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  domain TEXT NOT NULL,
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE role_permissions (
  role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  email TEXT NOT NULL UNIQUE,
  phone_reference TEXT,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'LOCKED', 'DISABLED')),
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_users_tenant ON users (tenant_id);

CREATE TABLE user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
  organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
  granted_by UUID REFERENCES users(id) ON DELETE SET NULL,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (user_id, role_id, organization_id)
);
CREATE INDEX idx_user_roles_user ON user_roles (user_id);

CREATE TABLE organization_memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  membership_status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (
    membership_status IN ('ACTIVE', 'INVITED', 'SUSPENDED', 'REVOKED')
  ),
  job_title TEXT,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (organization_id, user_id)
);
CREATE INDEX idx_org_memberships_user ON organization_memberships (user_id);

CREATE TABLE service_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  account_name TEXT NOT NULL,
  client_id TEXT NOT NULL UNIQUE,
  secret_hash TEXT NOT NULL,
  scopes TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'REVOKED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_used_at TIMESTAMPTZ
);

CREATE TABLE user_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  refresh_token_hash TEXT NOT NULL UNIQUE,
  device_label TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_user_sessions_user ON user_sessions (user_id, expires_at);

-- -----------------------------------------------------------------------------
-- Domain B: Patient & Emergency Intake (Minimal Coordination Data Only — No Aadhaar)
-- -----------------------------------------------------------------------------

CREATE TABLE patient_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  user_id UUID UNIQUE REFERENCES users(id) ON DELETE SET NULL,
  patient_ref_code TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  contact_reference TEXT,
  preferred_language TEXT NOT NULL DEFAULT 'en',
  coordination_notes TEXT,
  affordability_preference TEXT CHECK (
    affordability_preference IS NULL OR affordability_preference IN ('PUBLIC', 'LOW_COST', 'INSURED', 'ANY')
  ),
  consent_version TEXT NOT NULL DEFAULT 'v1',
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_patient_profiles_tenant ON patient_profiles (tenant_id);

CREATE TABLE emergency_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_profile_id UUID NOT NULL REFERENCES patient_profiles(id) ON DELETE CASCADE,
  contact_name TEXT NOT NULL,
  relationship TEXT NOT NULL,
  contact_reference TEXT NOT NULL,
  preferred_language TEXT NOT NULL DEFAULT 'en',
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_emergency_contacts_patient ON emergency_contacts (patient_profile_id);

CREATE TABLE incident_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  description TEXT NOT NULL,
  requires_capability_code TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE incident_location_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  location_label TEXT NOT NULL,
  village_or_locality TEXT,
  landmark_description TEXT,
  address_line TEXT,
  jurisdiction_code TEXT NOT NULL,
  latitude DOUBLE PRECISION CHECK (latitude IS NULL OR (latitude >= -90 AND latitude <= 90)),
  longitude DOUBLE PRECISION CHECK (longitude IS NULL OR (longitude >= -180 AND longitude <= 180)),
  coordinate_accuracy_meters DOUBLE PRECISION CHECK (
    coordinate_accuracy_meters IS NULL OR coordinate_accuracy_meters >= 0
  ),
  location_confidence TEXT NOT NULL CHECK (location_confidence IN ('HIGH', 'MEDIUM', 'LOW', 'NONE')),
  location_source TEXT NOT NULL CHECK (
    location_source IN ('DEVICE_GPS', 'CALLER_PIN', 'LANDMARK_ONLY', 'DISPATCHER_ENTRY', 'SIMULATION')
  ),
  is_rural_area BOOLEAN NOT NULL DEFAULT FALSE,
  captured_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (
    (latitude IS NULL AND longitude IS NULL)
    OR (latitude IS NOT NULL AND longitude IS NOT NULL)
  )
);

CREATE TABLE emergency_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  request_ref TEXT NOT NULL UNIQUE,
  requester_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  patient_profile_id UUID REFERENCES patient_profiles(id) ON DELETE SET NULL,
  incident_category_id UUID NOT NULL REFERENCES incident_categories(id) ON DELETE RESTRICT,
  location_record_id UUID NOT NULL REFERENCES incident_location_records(id) ON DELETE RESTRICT,
  request_source TEXT NOT NULL CHECK (
    request_source IN ('PATIENT_PORTAL', 'CALL_CENTER', 'CLINICIAN_TRANSFER', 'OFFLINE_RELAY', 'SIMULATION')
  ),
  reported_severity TEXT NOT NULL CHECK (
    reported_severity IN ('LOW', 'MODERATE', 'HIGH', 'CRITICAL', 'UNSPECIFIED')
  ),
  severity_source TEXT NOT NULL CHECK (
    severity_source IN ('CALLER_REPORTED', 'DISPATCHER_RECORDED', 'CLINICIAN_RECORDED', 'APPROVED_PROTOCOL')
  ),
  request_status TEXT NOT NULL CHECK (
    request_status IN ('RECEIVED', 'LINKED_TO_MISSION', 'CANCELLED', 'CLOSED')
  ),
  operational_notes TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  data_origin TEXT NOT NULL DEFAULT 'simulation' CHECK (data_origin IN ('simulation', 'live')),
  requested_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_emergency_requests_tenant_status ON emergency_requests (tenant_id, request_status, requested_at DESC);
CREATE INDEX idx_emergency_requests_requester ON emergency_requests (requester_user_id);

CREATE TABLE emergency_assessments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  emergency_request_id UUID NOT NULL REFERENCES emergency_requests(id) ON DELETE CASCADE,
  recorded_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  source_authority TEXT NOT NULL CHECK (
    source_authority IN ('AUTHORIZED_DISPATCHER', 'CLINICIAN_AUTHOR', 'APPROVED_PROCEDURE', 'CALLER_SELF_REPORT')
  ),
  severity_classification TEXT NOT NULL CHECK (
    severity_classification IN ('LOW', 'MODERATE', 'HIGH', 'CRITICAL', 'UNDETERMINED')
  ),
  required_vehicle_category TEXT,
  required_capability_code TEXT,
  operational_summary TEXT NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_emergency_assessments_request ON emergency_assessments (emergency_request_id, recorded_at DESC);

-- -----------------------------------------------------------------------------
-- Domain C: Ambulance Fleet Management
-- -----------------------------------------------------------------------------

CREATE TABLE ambulance_operators (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  organization_id UUID NOT NULL UNIQUE REFERENCES organizations(id) ON DELETE CASCADE,
  operator_code TEXT NOT NULL UNIQUE,
  operator_name TEXT NOT NULL,
  authorization_status TEXT NOT NULL CHECK (
    authorization_status IN ('AUTHORIZED', 'UNDER_REVIEW', 'SUSPENDED', 'UNAUTHORIZED')
  ),
  license_reference TEXT NOT NULL,
  contact_reference TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE ambulance_types (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE CHECK (code IN ('BLS', 'ALS', 'ICU', 'NEONATAL', 'FIRST_RESPONDER')),
  display_name TEXT NOT NULL,
  tier_rank INTEGER NOT NULL CHECK (tier_rank >= 1),
  description TEXT NOT NULL,
  required_equipment_codes TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[]
);

CREATE TABLE ambulance_service_zones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  zone_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  jurisdiction_code TEXT NOT NULL,
  zone_type TEXT NOT NULL CHECK (zone_type IN ('URBAN', 'SEMI_URBAN', 'RURAL', 'CORRIDOR')),
  min_recommended_active_units INTEGER NOT NULL DEFAULT 1 CHECK (min_recommended_active_units >= 0),
  boundary_geojson JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE ambulances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  operator_id UUID NOT NULL REFERENCES ambulance_operators(id) ON DELETE RESTRICT,
  ambulance_type_id UUID NOT NULL REFERENCES ambulance_types(id) ON DELETE RESTRICT,
  service_zone_id UUID NOT NULL REFERENCES ambulance_service_zones(id) ON DELETE RESTRICT,
  vehicle_code TEXT NOT NULL UNIQUE,
  registration_reference TEXT NOT NULL UNIQUE,
  operational_status TEXT NOT NULL CHECK (
    operational_status IN (
      'AVAILABLE',
      'ASSIGNED',
      'EN_ROUTE_TO_PATIENT',
      'AT_PICKUP_LOCATION',
      'TRANSPORTING',
      'AT_RECEIVING_FACILITY',
      'RETURNING',
      'OUT_OF_SERVICE',
      'SUSPENDED'
    )
  ),
  readiness_state TEXT NOT NULL CHECK (
    readiness_state IN ('VERIFIED_CURRENT', 'REPORTED', 'STALE', 'UNKNOWN', 'SUSPENDED_OUT_OF_SERVICE')
  ),
  current_latitude DOUBLE PRECISION CHECK (
    current_latitude IS NULL OR (current_latitude >= -90 AND current_latitude <= 90)
  ),
  current_longitude DOUBLE PRECISION CHECK (
    current_longitude IS NULL OR (current_longitude >= -180 AND current_longitude <= 180)
  ),
  current_heading_deg DOUBLE PRECISION CHECK (
    current_heading_deg IS NULL OR (current_heading_deg >= 0 AND current_heading_deg < 360)
  ),
  location_source TEXT NOT NULL CHECK (
    location_source IN ('SIMULATION', 'VEHICLE_GPS', 'CREW_DEVICE', 'BASE_STATION', 'UNKNOWN')
  ),
  last_location_at TIMESTAMPTZ,
  last_verified_at TIMESTAMPTZ,
  service_capabilities TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_ambulances_zone_status ON ambulances (service_zone_id, operational_status, readiness_state);
CREATE INDEX idx_ambulances_operator ON ambulances (operator_id);

CREATE TABLE ambulance_equipment (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ambulance_id UUID NOT NULL REFERENCES ambulances(id) ON DELETE CASCADE,
  equipment_code TEXT NOT NULL,
  equipment_name TEXT NOT NULL,
  is_mandatory BOOLEAN NOT NULL DEFAULT TRUE,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 0),
  operational_condition TEXT NOT NULL CHECK (
    operational_condition IN ('OPERATIONAL', 'DEGRADED', 'MISSING', 'EXPIRED')
  ),
  expiry_date DATE,
  UNIQUE (ambulance_id, equipment_code)
);

CREATE TABLE ambulance_equipment_checks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ambulance_id UUID NOT NULL REFERENCES ambulances(id) ON DELETE CASCADE,
  equipment_id UUID REFERENCES ambulance_equipment(id) ON DELETE SET NULL,
  checked_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  check_status TEXT NOT NULL CHECK (check_status IN ('PASSED', 'FAILED', 'INCOMPLETE')),
  checklist_notes TEXT,
  checked_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_equipment_checks_ambulance ON ambulance_equipment_checks (ambulance_id, checked_at DESC);

CREATE TABLE ambulance_crews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ambulance_id UUID NOT NULL REFERENCES ambulances(id) ON DELETE CASCADE,
  crew_code TEXT NOT NULL UNIQUE,
  shift_label TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE crew_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  operator_id UUID NOT NULL REFERENCES ambulance_operators(id) ON DELETE RESTRICT,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  crew_id UUID REFERENCES ambulance_crews(id) ON DELETE SET NULL,
  display_name TEXT NOT NULL,
  certification_role TEXT NOT NULL CHECK (
    certification_role IN ('DRIVER_EMT', 'PARAMEDIC', 'EMT_BASIC', 'CRITICAL_CARE_NURSE', 'CREW_LEAD')
  ),
  credential_reference TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'OFF_DUTY', 'SUSPENDED')),
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_crew_members_crew ON crew_members (crew_id);

CREATE TABLE crew_shift_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  crew_id UUID NOT NULL REFERENCES ambulance_crews(id) ON DELETE CASCADE,
  ambulance_id UUID NOT NULL REFERENCES ambulances(id) ON DELETE CASCADE,
  duty_status TEXT NOT NULL CHECK (duty_status IN ('ON_DUTY', 'BREAK', 'OFF_DUTY', 'UNCONFIRMED')),
  shift_start TIMESTAMPTZ NOT NULL,
  shift_end TIMESTAMPTZ,
  confirmed_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  confirmed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_crew_shifts_ambulance ON crew_shift_records (ambulance_id, shift_start DESC);

CREATE TABLE ambulance_status_history (
  id BIGSERIAL PRIMARY KEY,
  ambulance_id UUID NOT NULL REFERENCES ambulances(id) ON DELETE CASCADE,
  previous_status TEXT,
  new_status TEXT NOT NULL CHECK (
    new_status IN (
      'AVAILABLE',
      'ASSIGNED',
      'EN_ROUTE_TO_PATIENT',
      'AT_PICKUP_LOCATION',
      'TRANSPORTING',
      'AT_RECEIVING_FACILITY',
      'RETURNING',
      'OUT_OF_SERVICE',
      'SUSPENDED'
    )
  ),
  changed_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  reason TEXT,
  source TEXT NOT NULL DEFAULT 'SYSTEM',
  changed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_ambulance_status_history_amb ON ambulance_status_history (ambulance_id, changed_at DESC);

CREATE TABLE ambulance_location_history (
  id BIGSERIAL PRIMARY KEY,
  ambulance_id UUID NOT NULL REFERENCES ambulances(id) ON DELETE CASCADE,
  latitude DOUBLE PRECISION CHECK (latitude IS NULL OR (latitude >= -90 AND latitude <= 90)),
  longitude DOUBLE PRECISION CHECK (longitude IS NULL OR (longitude >= -180 AND longitude <= 180)),
  heading_deg DOUBLE PRECISION CHECK (heading_deg IS NULL OR (heading_deg >= 0 AND heading_deg < 360)),
  speed_kph DOUBLE PRECISION CHECK (speed_kph IS NULL OR speed_kph >= 0),
  accuracy_meters DOUBLE PRECISION CHECK (accuracy_meters IS NULL OR accuracy_meters >= 0),
  location_source TEXT NOT NULL CHECK (
    location_source IN ('SIMULATION', 'VEHICLE_GPS', 'CREW_DEVICE', 'BASE_STATION', 'UNKNOWN')
  ),
  is_simulated BOOLEAN NOT NULL DEFAULT TRUE,
  recorded_at TIMESTAMPTZ NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_ambulance_location_history_amb ON ambulance_location_history (ambulance_id, recorded_at DESC);
