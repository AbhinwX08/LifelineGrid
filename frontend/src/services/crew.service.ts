import { apiGet, apiPost } from './http-client';

export interface CrewTeamMember {
  id: string;
  display_name: string;
  certification_role: string;
  status: string;
}

export interface CrewOpenIssue {
  id: string;
  issue_category: string;
  severity: string;
  explanation: string | null;
  triggered_restriction: boolean;
  resolution_status: string;
  reported_at: string;
}

export interface CrewMissionTimelineEvent {
  id: string;
  event_type: string;
  actor_role: string | null;
  reason: string | null;
  previous_state: string | null;
  new_state: string | null;
  event_occurred_at: string;
  visibility_scope: string;
}

export interface CrewMissionNote {
  id: string;
  visibility_scope: string;
  body: string;
  created_at: string;
  author_name: string;
}

export interface CrewEscalation {
  id: string;
  exception_type: string;
  severity: string;
  status: string;
  summary: string;
  raised_at: string;
  resolved_at: string | null;
}

export interface CrewNotificationRow {
  id: string;
  care_mission_id: string | null;
  channel: string;
  event_type: string;
  title: string;
  body: string;
  is_read: boolean;
  created_at: string;
}

export interface CrewActiveMission {
  id: string;
  missionCode: string;
  currentState: string;
  canonicalStage: string;
  isActive: boolean;
  versionNumber: number;
  assignmentStatus: string;
  declineNote?: string | null;
  jurisdictionCode: string;
  categoryName: string | null;
  reportedSeverity: string | null;
  zoneName: string | null;
  updatedAt: string;
  createdAt: string;
  pickup: {
    locationLabel: string | null;
    landmarkDescription: string | null;
    latitude: number | null;
    longitude: number | null;
    locationSource: string | null;
    locationConfidence: string | null;
  };
  destination: {
    name: string;
    facilityCode: string | null;
    addressLine: string | null;
    latitude: number | null;
    longitude: number | null;
    referralStatus: string | null;
    capacityConfirmationState: string | null;
    arrivalStatus: string | null;
  } | null;
  eta: {
    minSeconds: number | null;
    maxSeconds: number | null;
    source: string;
    isSimulated: boolean;
  };
  patient: {
    refCode: string;
    displayName: string | null;
    preferredLanguage: string | null;
    coordinationNotes: string | null;
    age: number | null;
    bloodGroup: string | null;
    allergies: string | null;
    conditions: string | null;
    medicalHistory: string | null;
    verificationNote: string;
  } | null;
  timeline: CrewMissionTimelineEvent[];
  notes: CrewMissionNote[];
  escalations: CrewEscalation[];
  handover: {
    id: string;
    handover_status: string;
    handover_notes: string | null;
    exception_reason: string | null;
    handed_over_at: string;
  } | null;
}

export interface CrewWorkspacePayload {
  capturedAt: string;
  authorizedVehicles?: Array<{ ambulanceId: string; vehicleCode: string }>;
  crew: {
    crewMemberId: string | null;
    displayName: string;
    email?: string;
    certificationRole: string;
    credentialReference: string | null;
    memberStatus: string;
    operatorName: string;
    organizationId?: string | null;
    organizationName?: string;
    crewCode: string | null;
    shiftLabel: string | null;
  };
  vehicle: {
    id: string;
    vehicleCode: string | null;
    registrationReference: string | null;
    operationalStatus: string | null;
    typeCode: string | null;
    typeName: string | null;
    zoneName: string | null;
    latitude: number | null;
    longitude: number | null;
    speedKph: number | null;
    headingDeg: number | null;
    locationSource: string;
    isSimulatedLocation: boolean;
    locationRecordedAt: string | null;
  } | null;
  trustnet: {
    verification_status: string;
    verification_category: string;
    evidence_reference: string | null;
    verification_timestamp: string | null;
    expiry_timestamp: string | null;
    suspension_reason: string | null;
    status_reason: string;
  };
  activeShift: {
    shift_id: string;
    ambulance_id: string;
    checkin_status: string;
    last_checkin_at: string | null;
    next_checkin_due: string | null;
    shift_status: string;
    duty_status: string;
    shift_start: string;
  } | null;
  teamMembers: CrewTeamMember[];
  openIssues: CrewOpenIssue[];
  activeMission: CrewActiveMission | null;
  missionHistory: Array<{
    id: string;
    mission_code: string;
    current_state: string;
    canonicalStage: string;
    isActive: boolean;
    updated_at: string;
    category_name: string | null;
    receiving_hospital_name: string | null;
  }>;
  notifications: CrewNotificationRow[];
  integrations: {
    liveGpsConfigured: boolean;
    liveVitalsConfigured: boolean;
    liveRoutingConfigured: boolean;
    weatherProviderConfigured: boolean;
    externalMessagingConfigured: boolean;
    map3dEnabled: boolean;
  };
}

export interface RelayCrewOptionDto {
  crewMemberId: string;
  userId: string;
  crewId: string;
  crewCode: string | null;
  displayName: string;
  certificationRole: string;
  memberStatus: string;
  accountStatus: string;
  email: string | null;
  demoEligible: boolean;
  blockedReason: string | null;
  isAuthorizedForCurrentUser: boolean;
}

export interface RelayFleetVehicleDto {
  ambulanceId: string;
  vehicleCode: string;
  registrationReference: string | null;
  category: string;
  categoryDisplayName: string;
  operatorName: string;
  organizationId: string;
  organizationName: string;
  zoneName: string | null;
  operationalStatus: string;
  readinessState: string | null;
  trustnetStatus: string;
  passportExpiry: string | null;
  checkinStatus: string;
  nextCheckinDue: string | null;
  isCheckinExpired: boolean;
  hasBlockingMaintenance: boolean;
  hasActiveAssignment: boolean;
  activeAssignmentStatus: string | null;
  activeMissionCode?: string | null;
  activeMissionState?: string | null;
  isDemo: boolean;
  crewCount: number;
  crewOptions: RelayCrewOptionDto[];
  crewConfigured: boolean;
  crewCode: string | null;
  crewMemberName: string | null;
  crewRole: string | null;
  crewAccountStatus: string | null;
  crewDisplayEmail: string | null;
  crewMappingIssue: string | null;
  isAuthorizedForCurrentUser: boolean;
  eligibilitySummary:
    | 'READY_AVAILABLE'
    | 'ASSIGNED_ACTIVE'
    | 'SUSPENDED_OR_OOS'
    | 'READINESS_BLOCKED'
    | 'MAINTENANCE_BLOCKED'
    | 'CREW_UNCONFIGURED';
  updatedAt: string;
}

export interface RelayFleetListResponse {
  capturedAt: string;
  demoModeEnabled: boolean;
  totalCount: number;
  vehicles: RelayFleetVehicleDto[];
  dataProvenance: string;
}

export interface RelayVehicleCrewIdentityDto {
  ambulanceId: string;
  vehicleCode: string;
  category: string;
  categoryDisplayName: string;
  operatorName: string;
  organizationId: string;
  organizationName: string;
  zoneName: string | null;
  operationalStatus: string;
  trustnetStatus: string;
  isDemo: boolean;
  crewCount: number;
  crewOptions: RelayCrewOptionDto[];
  selectedCrewMemberId: string | null;
  crewConfigured: boolean;
  crewCode: string | null;
  crewMemberName: string | null;
  crewRole: string | null;
  crewAccountStatus: string | null;
  crewDisplayEmail: string | null;
  blockedReason: string | null;
  demoModeEnabled: boolean;
  isAuthorizedForCurrentUser: boolean;
}

export async function fetchRelayFleetVehiclesApi(
  signal?: AbortSignal
): Promise<RelayFleetListResponse> {
  const res = await apiGet<RelayFleetListResponse>('/fleet/relay/vehicles', signal);
  return res.data;
}

export async function fetchRelayVehicleCrewIdentityApi(
  ambulanceId: string,
  signal?: AbortSignal,
  crewMemberId?: string | null
): Promise<RelayVehicleCrewIdentityDto> {
  const qs = crewMemberId ? `?crewMemberId=${encodeURIComponent(crewMemberId)}` : '';
  const res = await apiGet<RelayVehicleCrewIdentityDto>(
    `/fleet/relay/vehicles/${encodeURIComponent(ambulanceId)}/crew-identity${qs}`,
    signal
  );
  return res.data;
}

export async function fetchCrewWorkspaceApi(signal?: AbortSignal): Promise<CrewWorkspacePayload> {
  const res = await apiGet<CrewWorkspacePayload>('/fleet/me/workspace', signal);
  return res.data;
}

export async function fetchVehicleBoundCrewWorkspaceApi(
  ambulanceId: string,
  signal?: AbortSignal
): Promise<CrewWorkspacePayload> {
  const res = await apiGet<CrewWorkspacePayload>(
    `/fleet/ambulances/${encodeURIComponent(ambulanceId)}/workspace`,
    signal
  );
  return res.data;
}

export async function sendCrewMissionNoteApi(
  missionId: string,
  payload: {
    body: string;
    kind: 'CONTROL_MESSAGE' | 'SUPPORT_REQUEST' | 'HANDOVER_NOTE';
    ambulanceId?: string;
  }
) {
  const res = await apiPost<{
    note: CrewMissionNote;
    deliveryStatus: string;
    externalDelivery: string;
  }>(`/fleet/me/missions/${encodeURIComponent(missionId)}/notes`, payload);
  return res.data;
}

// -----------------------------------------------------------------------------
// Phase 02/03 — Ambulance Maintenance History APIs
// -----------------------------------------------------------------------------
export interface AmbulanceMaintenanceRecordDto {
  id: string;
  maintenance_type: string;
  maintenance_status: string;
  service_date: string;
  next_service_due_date: string | null;
  responsible_party: string | null;
  source_type: string;
  notes: string | null;
  is_demo: boolean;
  is_synthetic: boolean;
}

export interface AmbulanceMaintenanceHistoryDto {
  ambulanceId: string;
  vehicleCode: string;
  operationalStatus: string;
  dispatchRestriction: {
    isRestrictedByMaintenance: boolean;
    overdueAdvisoryCount: number;
    scheduledCount: number;
    precedenceRule: string;
  };
  pagination: { limit: number; offset: number; returned: number };
  records: AmbulanceMaintenanceRecordDto[];
}

export async function fetchMyAmbulanceMaintenanceApi(
  signal?: AbortSignal
): Promise<AmbulanceMaintenanceHistoryDto> {
  const res = await apiGet<AmbulanceMaintenanceHistoryDto>('/fleet/me/maintenance', signal);
  return res.data;
}

export async function fetchVehicleBoundMaintenanceApi(
  ambulanceId: string,
  signal?: AbortSignal
): Promise<AmbulanceMaintenanceHistoryDto> {
  const res = await apiGet<AmbulanceMaintenanceHistoryDto>(
    `/fleet/ambulances/${encodeURIComponent(ambulanceId)}/maintenance`,
    signal
  );
  return res.data;
}

export async function fetchAmbulanceMaintenanceApi(
  ambulanceId: string,
  status?: string,
  signal?: AbortSignal
): Promise<AmbulanceMaintenanceHistoryDto> {
  const qs = status ? `?status=${encodeURIComponent(status)}` : '';
  const res = await apiGet<AmbulanceMaintenanceHistoryDto>(
    `/fleet-maintenance/ambulances/${encodeURIComponent(ambulanceId)}${qs}`,
    signal
  );
  return res.data;
}
