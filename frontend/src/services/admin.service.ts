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

export interface EventHealthPayload {
  bus?: {
    activeStreams?: number;
    maxStreams?: number;
    totalPublished?: number;
  };
  relay?: {
    running?: boolean;
    lastTickAt?: string | null;
    lastError?: string | null;
    totalPublished?: number;
    totalFailed?: number;
    totalSkippedLock?: number;
  };
  lifecycleSweep?: {
    active?: boolean;
    running?: boolean;
    lastRunAt?: string | null;
    lastError?: string | null;
    totalRuns?: number;
    totalLockSkips?: number;
    totalOverlapSkips?: number;
    totalAssignmentsTimedOut?: number;
    totalReferralsExpired?: number;
    totalTenantsSkippedNoAdmin?: number;
    totalErrors?: number;
    intervalMs?: number;
    retention?: {
      enabled?: boolean;
      outboxRetentionDays?: number;
      idempotencyRetentionDays?: number;
      batchSize?: number;
      lastPruneAt?: string | null;
      totalOutboxDeleted?: number;
      totalIdempotencyDeleted?: number;
    };
  };
  eventDistribution?: {
    mode?: string;
    redisConfigured?: boolean;
    publisherConnected?: boolean;
    subscriberConnected?: boolean;
    crossInstanceActive?: boolean;
    localFallbackActive?: boolean;
    pollingFallbackAvailable?: boolean;
    message?: string;
  };
  instanceId?: string;
  staleThresholdSeconds?: number;
  outbox: {
    pendingCount: number | null;
    publishedCount?: number | null;
    inFlightClaimedCount: number | null;
    expiredClaimCount: number | null;
    failedAttemptsCount?: number | null;
    deadLetterCount: number | null;
    oldestUnpublishedAgeSeconds: number | null;
    lastSuccessfulPublishAt: string | null;
    lastFailedPublishAt?: string | null;
    collectedAt?: string;
    dataSourceStatus?: 'AVAILABLE' | 'UNAVAILABLE';
    retryDistribution: {
      attempts0: number | null;
      attempts1to4: number | null;
      deadLetter5Plus: number | null;
    };
    replayRequestsTotal: number;
    resyncRequiredTotal: number;
    overallStatus:
      | 'HEALTHY'
      | 'DELAYED'
      | 'RETRYING'
      | 'DEAD_LETTERED'
      | 'REDIS_UNAVAILABLE'
      | 'DB_UNAVAILABLE';
    clientProcessingAckSupported: boolean;
    externalAlertingSupported: boolean;
  };
  globalMetrics?: {
    metricScope: 'TENANT_DURABLE_AND_PLATFORM_INSTANCES';
    dlqReplaysRequestedTotal: number | null;
    lastDlqReplayRequestedAt: string | null;
    instancesActiveCount: number | null;
    instancesStaleCount: number | null;
    instancesDrainingCount: number | null;
    instancesStoppedCount: number | null;
    instancesTotalCount: number | null;
    summedInstanceDiagnostics: {
      metricScope: 'SUM_OF_REPORTED_INSTANCES';
      activeSseStreamsActiveInstances: number | null;
      replayRequestsTotal: number | null;
      resyncRequiredTotal: number | null;
      relayTotalRelayed: number | null;
      relayTotalErrors: number | null;
      relayTotalRecoveredClaims: number | null;
      sweepTotalRuns: number | null;
      sweepTotalErrors: number | null;
      sweepTotalLockSkips: number | null;
      sweepTotalAssignmentsTimedOut: number | null;
      sweepTotalReferralsExpired: number | null;
      sweepTotalTenantsSkippedNoAdmin: number | null;
      sweepTotalTenantsFailed: number | null;
      retentionTotalOutboxDeleted: number | null;
      retentionTotalIdempotencyDeleted: number | null;
      note: string;
    };
  };
  instances?: Array<{
    instanceId: string;
    instanceRole: string;
    appVersion: string;
    status: 'HEALTHY' | 'DEGRADED' | 'DRAINING' | 'STOPPED';
    freshness: 'ACTIVE' | 'STALE' | 'DRAINING' | 'STOPPED';
    isCurrentInstance: boolean;
    startedAt: string;
    lastHeartbeatAt: string;
    heartbeatAgeSeconds: number;
    activeSseStreams: number;
    relayActive: boolean;
    relayTotalRelayed: number;
    relayTotalErrors: number;
    relayTotalRecoveredClaims: number;
    relayLastTickAt: string | null;
    replayRequestsTotal: number;
    resyncRequiredTotal: number;
    sweepActive: boolean;
    sweepTotalRuns: number;
    sweepTotalErrors: number;
    sweepTotalLockSkips: number;
    sweepTotalAssignmentsTimedOut: number;
    sweepTotalReferralsExpired: number;
    sweepTotalTenantsSkippedNoAdmin: number;
    sweepTotalTenantsFailed: number;
    retentionTotalOutboxDeleted: number;
    retentionTotalIdempotencyDeleted: number;
    redisConfigured: boolean;
    redisPublisherConnected: boolean;
    redisSubscriberConnected: boolean;
    lastErrorCategory: string | null;
  }>;
  dataQuality?: {
    instanceRegistryAvailable: boolean;
    auditMetricsAvailable: boolean;
    partialReporting: boolean;
    staleInstancesCount: number;
    unavailableSources: string[];
  };
  browserAcks?: {
    processedCount: number | null;
    failedCount: number | null;
    retryRequiredCount: number | null;
    totalDuplicateDeliveries: number | null;
    totalAttempts: number | null;
    oldestUnresolvedAgeSeconds: number | null;
    staleUnresolvedCount: number | null;
    byWorkspace: Array<{
      workspaceType: string;
      processed: number;
      failed: number;
      retryRequired: number;
    }>;
    recentFailureCategories: Array<{
      category: string;
      count: number;
    }>;
    collectedAt: string;
    dataSourceStatus: 'AVAILABLE' | 'UNAVAILABLE';
    clinicalCompletionEquivalence: false;
    deliveryGuarantee: 'AT_LEAST_ONCE_WITH_IDEMPOTENT_PROCESSING';
  };
}

export type DeadLetterErrorCategory =
  | 'REDIS_ERROR'
  | 'TIMEOUT'
  | 'CONNECTION_ERROR'
  | 'PAYLOAD_ERROR'
  | 'UNKNOWN';

export type DeadLetterChannelScope = 'TENANT' | 'ROLE' | 'ORG' | 'USER' | 'MISSION';

export interface DeadLetterEventDto {
  sequenceId: string;
  eventId: string;
  tenantId?: string;
  eventType: string;
  channelScope: string;
  careMissionId: string | null;
  attempts: number;
  errorCategory?: DeadLetterErrorCategory;
  lastError: string | null;
  firstFailedAt: string | null;
  lastFailedAt: string | null;
  lastAttemptAt?: string | null;
  claimedBy: string | null;
  claimExpiresAt: string | null;
  isClaimed: boolean;
  replayEligible: boolean;
  isSimulated: boolean;
  occurredAt: string;
}

export interface DeadLetterQueryParams {
  limit?: number;
  offset?: number;
  eventType?: string;
  channelScope?: DeadLetterChannelScope | '';
  errorCategory?: DeadLetterErrorCategory | '';
  dateFrom?: string;
  dateTo?: string;
}

export interface DeadLetterListPayload {
  events: DeadLetterEventDto[];
  count: number;
  totalCount?: number;
  limit?: number;
  offset?: number;
  hasMore?: boolean;
}

export const fetchEventHealthApi = (signal?: AbortSignal) =>
  apiGet<EventHealthPayload>('/events/health', signal);

export const fetchDeadLetterEventsApi = (
  limitOrParams: number | DeadLetterQueryParams = 50,
  signal?: AbortSignal
) => {
  const params: DeadLetterQueryParams =
    typeof limitOrParams === 'number' ? { limit: limitOrParams } : limitOrParams;
  const clampedLimit = Math.min(Math.max(Math.floor(params.limit ?? 50), 1), 200);
  const clampedOffset = Math.min(Math.max(Math.floor(params.offset ?? 0), 0), 10_000);
  const qs = new URLSearchParams();
  qs.set('limit', String(clampedLimit));
  if (clampedOffset > 0) qs.set('offset', String(clampedOffset));
  if (params.eventType?.trim()) qs.set('eventType', params.eventType.trim());
  if (params.channelScope) qs.set('channelScope', params.channelScope);
  if (params.errorCategory) qs.set('errorCategory', params.errorCategory);
  if (params.dateFrom) qs.set('dateFrom', params.dateFrom);
  if (params.dateTo) qs.set('dateTo', params.dateTo);
  return apiGet<DeadLetterListPayload>(`/events/dead-letter?${qs.toString()}`, signal);
};

export const replayDeadLetterEventApi = (sequenceId: string) =>
  apiPost<{
    sequenceId: string;
    status: string;
    deliveryGuaranteed?: boolean;
    requestId?: string | null;
  }>(`/events/dead-letter/${encodeURIComponent(sequenceId)}/replay`, {});
