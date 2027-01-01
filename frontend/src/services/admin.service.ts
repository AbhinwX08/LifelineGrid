import { apiGet, apiGetBlob, apiPost } from './http-client';

export interface AdminEcosystemSummary {
  dataOrigin: string;
  deploymentScope: string;
  capturedAt: string;
  counts: {
    organizations: number;
    hospitals: number;
    ambulances: number;
    activeUsers: number;
    dispatchers: number;
    clinicians: number;
    activeMissions: number;
    totalMissions: number;
    totalReferrals: number;
    trustnet: {
      verified: number;
      stale: number;
      pendingOrUnknown: number;
      suspended: number;
    };
  };
  network: {
    hospitals: Array<{
      id: string;
      facility_code: string;
      name: string;
      facility_type: string;
      operating_status: string;
      latitude: number | null;
      longitude: number | null;
      trustnet_status: string;
      verification_timestamp: string | null;
    }>;
    ambulances: Array<{
      id: string;
      vehicle_code: string;
      registration_reference: string;
      operational_status: string;
      latitude: number | null;
      longitude: number | null;
      type_code: string;
      trustnet_status: string;
      verification_timestamp: string | null;
    }>;
    dispatchCentres: Array<{
      id: string;
      org_code: string;
      name: string;
      status: string;
    }>;
    zones: Array<{
      id: string;
      zone_code: string;
      name: string;
      zone_type: string;
      min_recommended_active_units: number;
    }>;
    activeMissions: Array<{
      id: string;
      mission_code: string;
      current_state: string;
      location_label: string | null;
      latitude: number | null;
      longitude: number | null;
      location_source: string | null;
      updated_at: string;
    }>;
    locationProvenance: string;
  };
}

export interface AdminServiceHealthRow {
  key: string;
  label: string;
  status: string;
  detail: string;
}

export interface SystemReadinessPayload {
  status: string;
  service: string;
  phase?: string;
  database: {
    status: string;
    engine: string;
    postgisAvailable?: boolean;
    schemaMigrationsCount?: number;
    latencyMs?: number;
    message?: string;
  };
  rateLimiting?: {
    store: string;
    redisConfigured?: boolean;
    redisConnected?: boolean;
    sharedAcrossInstances?: boolean;
    message?: string;
  };
  eventDistribution?: {
    mode: string;
    redisConfigured?: boolean;
    publisherConnected?: boolean;
    subscriberConnected?: boolean;
    crossInstanceActive?: boolean;
    localFallbackActive?: boolean;
    pollingFallbackAvailable?: boolean;
    message?: string;
  };
  integrations?: {
    mapProvider?: string;
    routingProvider?: string;
    trafficProvider?: string;
    telemetryMode?: string;
  };
}

export const fetchSystemReadinessApi = (signal?: AbortSignal) =>
  apiGet<SystemReadinessPayload>('/health/ready', signal);

export interface AdminAlertRow {
  id: string;
  severity: string;
  source: string;
  title: string;
  recommendedAction: string;
  entityRef?: string;
  status?: string;
  createdAt?: string;
  detectedAt?: string;
}

export interface AdminOperationalIncidentRow {
  id: string;
  incident_reference?: string;
  severity: string;
  source_component: string;
  summary: string;
  incident_status: string;
  related_entity_type?: string | null;
  related_entity_id?: string | null;
  internal_note?: string | null;
  resolution_summary?: string | null;
  resolved_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface AdminAuditEventRow {
  id: string;
  action: string;
  entity_type: string;
  entity_id: string;
  actor_role: string | null;
  reason: string | null;
  event_timestamp: string;
}

export interface AdminOrgRow {
  id: string;
  org_code: string;
  name: string;
  organization_type: string;
  status: string;
  jurisdiction_code?: string;
  updated_at?: string;
  latest_verification_status?: string | null;
  latest_decision_reason?: string | null;
  latest_reviewed_at?: string | null;
}

export interface AdminAnalyticsPayload {
  missions: {
    sampleSize: number;
    avgMinutesToAssignment: number | null;
    avgMinutesToCrewAck: number | null;
  };
  referrals: {
    sampleSize: number;
    accepted: number;
    declined: number;
    pending: number;
    unconfirmedCapacity: number;
  };
  handovers: {
    initiated: number;
    completed: number;
    avgDurationMinutes: number | null;
  };
}

export interface AdminSearchResults {
  hospitals: Array<{ id: string; code: string; name: string; status: string }>;
  ambulances: Array<{ id: string; code: string; name: string; status: string }>;
  organizations: Array<{ id: string; code: string; name: string; status: string }>;
  missions: Array<{ id: string; code: string; name: string; status: string }>;
}

export async function fetchAdminCoreBundle(signal?: AbortSignal) {
  const [summary, alerts, orgs, analytics, services, audit] = await Promise.all([
    apiGet<AdminEcosystemSummary>('/admin/ecosystem/summary', signal),
    apiGet<{ alerts: AdminAlertRow[] }>('/admin/alerts', signal),
    apiGet<{ organizations: AdminOrgRow[] }>('/admin/organizations', signal),
    apiGet<AdminAnalyticsPayload>('/admin/analytics/overview', signal),
    apiGet<{ capturedAt?: string; services: AdminServiceHealthRow[] }>('/admin/services/health', signal),
    apiGet<{ events: AdminAuditEventRow[] }>('/admin/audit?limit=15', signal),
  ]);
  return {
    summary: summary.data,
    alerts: alerts.data.alerts,
    organizations: orgs.data.organizations,
    analytics: analytics.data,
    services: services.data.services,
    servicesCapturedAt: services.data.capturedAt ?? null,
    auditEvents: audit.data.events,
  };
}

export const fetchAdminUsersApi = (search = '', role = '') => {
  const p = new URLSearchParams();
  if (search) p.set('search', search);
  if (role) p.set('role', role);
  const qs = p.toString();
  return apiGet<{ users: Array<Record<string, unknown>> }>(`/admin/ecosystem/users${qs ? `?${qs}` : ''}`);
};

export const fetchAdminRolesMatrixApi = () =>
  apiGet<{
    roles: Array<{ code: string; name: string; description: string; dashboard_scope: string }>;
    permissions: Array<{ code: string; domain: string; description: string }>;
    mappings: Array<{ role_code: string; permission_code: string }>;
    userCounts: Array<{ role_code: string; user_count: number }>;
    permissionNamingAudit: {
      hasReferralColonReview: boolean;
      hasReferralDotReview: boolean;
      note: string;
    };
  }>('/admin/ecosystem/roles-matrix');

export const fetchAdminHospitalsApi = () =>
  apiGet<{ hospitals: Array<Record<string, unknown>> }>('/admin/ecosystem/hospitals');

export const fetchAdminAmbulancesApi = () =>
  apiGet<{ locationProvenance: string; ambulances: Array<Record<string, unknown>> }>('/admin/ecosystem/ambulances');

export const fetchAdminCliniciansApi = () =>
  apiGet<{ clinicians: Array<Record<string, unknown>> }>('/admin/ecosystem/clinicians');

export const fetchAdminDispatchersApi = () =>
  apiGet<{ dispatchers: Array<Record<string, unknown>> }>('/admin/ecosystem/dispatchers');

export const fetchAdminPatientServicesApi = () =>
  apiGet<{
    dataMinimizationNotice: string;
    totals: Record<string, number>;
    missionsByState: Array<{ state: string; count: number }>;
    requestsByCategory: Array<{ category: string; count: number }>;
  }>('/admin/ecosystem/patient-services');

export const fetchAdminTrustnetEvidenceApi = () =>
  apiGet<{ evidence: Array<Record<string, unknown>> }>('/admin/trustnet/evidence');

export const fetchAdminIncidentsApi = (signal?: AbortSignal) =>
  apiGet<{ incidents: AdminOperationalIncidentRow[] }>('/admin/incidents', signal);

export const fetchAdminSearchApi = (q: string) =>
  apiGet<AdminSearchResults>(`/admin/ecosystem/search?q=${encodeURIComponent(q)}`);

export const decideOrgVerificationApi = (
  orgId: string,
  decision: 'VERIFIED' | 'SUSPENDED' | 'NEEDS_INFORMATION'
) =>
  apiPost(`/admin/verifications/${encodeURIComponent(orgId)}/decision`, {
    decision,
    reason: `Admin governance decision: ${decision}.`,
    evidenceReferences: decision === 'VERIFIED' ? ['ADMIN-GOV-REVIEW'] : [],
  });

export const updateIncidentStatusApi = (
  incidentId: string,
  status: 'ACKNOWLEDGED' | 'IN_PROGRESS' | 'RESOLVED',
  note?: string
) =>
  apiPost(`/admin/incidents/${encodeURIComponent(incidentId)}/status`, {
    status,
    note: note || `Admin updated incident to ${status}.`,
  });

export const searchAuditLogsApi = (action = '') => {
  const qs = action.trim() ? `?action=${encodeURIComponent(action.trim())}&limit=50` : '?limit=50';
  return apiGet<{ events: AdminAuditEventRow[] }>(`/admin/audit${qs}`);
};

export const exportAuditCsvApi = (filters?: { action?: string; entityId?: string }) => {
  const params = new URLSearchParams();
  const action = filters?.action?.trim();
  const entityId = filters?.entityId?.trim();
  if (action) params.set('action', action);
  if (entityId) params.set('entityId', entityId);
  const qs = params.toString();
  return apiGetBlob(`/admin/audit/export${qs ? `?${qs}` : ''}`, {
    accept: 'text/csv, application/json',
    expectedContentTypes: ['text/csv'],
  });
};

export interface AdminMissionCaseTimelineDto {
  dataMinimizationNotice: string;
  mission: {
    id: string;
    missionCode: string;
    currentState: string;
    source: string;
    jurisdictionCode: string;
    versionNumber: number;
    categoryCode: string | null;
    locationLabel: string | null;
    locationConfidence: string | null;
    hasActiveEscalation: boolean;
    activeEscalationCategory: string | null;
    patientRefCode: string | null;
    patientAccountLinked: boolean;
    responsibleDispatcherName: string | null;
    createdAt: string;
    updatedAt: string;
  };
  assignments: Array<{
    id: string;
    vehicle_code: string;
    assignment_status: string;
    is_override: boolean;
    assigned_at: string;
    acknowledged_at: string | null;
    completed_at: string | null;
  }>;
  referrals: Array<{
    id: string;
    public_reference: string | null;
    hospital_name: string | null;
    status: string;
    arrival_status: string | null;
    capacity_confirmation_state: string | null;
    attempt_sequence: number;
    created_at: string;
    accepted_at: string | null;
    arrived_at: string | null;
  }>;
  handovers: Array<{
    id: string;
    handover_reference: string | null;
    handover_status: string;
    hospital_name: string | null;
    initiated_at: string | null;
    handed_over_at: string | null;
    acknowledged_at: string | null;
    completed_at: string | null;
  }>;
  admissions: Array<{
    id: string;
    bed_category: string;
    status: string;
    hospital_name: string | null;
    reserved_at: string;
    admitted_at: string | null;
    closed_at: string | null;
  }>;
  clinicalOversight: {
    reviewCount: number;
    latestReviewAt: string | null;
    noteCount: number;
    latestNoteAt: string | null;
    contentRedacted: boolean;
  };
  timeline: Array<{
    id: string;
    stream: 'MISSION_EVENT' | 'AUDIT_EVENT';
    timestamp: string;
    type: string;
    actorRole: string;
    source: string;
    transition: string | null;
    summary: string;
  }>;
}

export const fetchAdminMissionCaseTimelineApi = (missionRef: string) =>
  apiGet<AdminMissionCaseTimelineDto>(
    `/admin/missions/${encodeURIComponent(missionRef.trim())}/case-timeline`
  );
