import { apiGet, apiPost } from './http-client';

export interface ClinicianProfile {
  id: string | null;
  organization_id: string | null;
  organization_name: string;
  display_name: string;
  specialty_area: string;
  license_reference: string | null;
  status: string;
  is_demo: boolean;
}

export interface ClinicianCredential {
  id: string;
  credential_code: string;
  issuing_body: string;
  verification_state: string;
  issued_at: string;
  expires_at: string | null;
}

export interface ClinicianAuthorization {
  id: string;
  scope_code: string;
  is_active: boolean;
  valid_from: string;
  valid_until: string | null;
}

export interface ClinicianDepartment {
  department_id: string;
  department_code: string;
  display_name: string;
  total_beds: number | null;
  available_beds: number | null;
  critical_care_beds_available: number | null;
  capacity_status: string | null;
  verification_state: string | null;
  observed_at: string | null;
}

export interface ClinicianMissionSummary {
  id: string;
  mission_code: string;
  current_state: string;
  jurisdiction_code: string;
  updated_at: string;
  created_at: string;
  patient_profile_id: string | null;
  patient_ref_code: string | null;
  patient_display_name: string | null;
  preferred_language: string | null;
  affordability_preference: string | null;
  coordination_notes: string | null;
  zone_name: string | null;
  location_label: string | null;
  incident_category_name: string | null;
  reported_severity: string | null;
}

export interface ClinicianPacketSummary {
  id: string;
  care_mission_id: string;
  mission_code: string;
  mission_state: string;
  attempt_sequence: number;
  status: string;
  required_capability_code: string;
  clinical_priority_basis: string;
  affordability_note: string | null;
  current_packet_version: number;
  version_number: number;
  capacity_confirmation_state: string | null;
  arrival_status: string | null;
  eta_source: string | null;
  is_simulated_eta: boolean | null;
  created_at: string;
  updated_at: string;
  receiving_hospital_name: string | null;
  receiving_hospital_code: string | null;
  sending_org_name: string;
  patient_profile_id: string | null;
  patient_ref_code: string | null;
  patient_display_name: string | null;
  preferred_language: string | null;
  coordination_notes: string | null;
  zone_name: string | null;
  jurisdiction_code: string | null;
  incident_category_name: string | null;
  reported_severity: string | null;
  location_label: string | null;
  latest_provenance: string | null;
  latest_summary_payload: Record<string, unknown> | null;
  latest_change_reason: string | null;
  latest_review_outcome: string | null;
  latest_review_note: string | null;
  latest_reviewed_at: string | null;
  open_clarifications: number;
  public_token_reference: string | null;
  token_state: string | null;
}

export interface ClinicianTimelineEvent {
  id: string;
  care_mission_id: string;
  mission_code: string;
  event_type: string;
  actor_role: string | null;
  reason: string | null;
  previous_state: string | null;
  new_state: string | null;
  event_occurred_at: string;
  visibility_scope: string;
}

export interface ClinicianNoteRow {
  id: string;
  care_mission_id: string;
  mission_code?: string;
  visibility_scope: string;
  body: string;
  created_at: string;
  author_name: string;
}

export interface ClinicianDocumentRow {
  id: string;
  care_mission_id?: string;
  mission_code?: string;
  document_kind: string;
  storage_key: string;
  visibility_scope: string;
  created_at: string;
}

export interface ClinicianOverviewPayload {
  capturedAt: string;
  clinician: ClinicianProfile;
  hospital: {
    id: string;
    facility_code: string;
    name: string;
    operating_status: string;
    address_line: string;
    jurisdiction_code: string;
  } | null;
  credentials: ClinicianCredential[];
  authorizations: ClinicianAuthorization[];
  permissionSummary: {
    canReview: boolean;
    canAuthor: boolean;
    matchedPermissionScheme: string;
  };
  counts: {
    patients: number;
    missions: number;
    emergencyCases: number;
    pendingReviews: number;
    openClarifications: number;
    totalPackets: number;
    handoverAcknowledged: number;
    documents: number;
    notes: number;
  };
  departments: ClinicianDepartment[];
  missions: ClinicianMissionSummary[];
  packets: ClinicianPacketSummary[];
  timeline: ClinicianTimelineEvent[];
  notes: ClinicianNoteRow[];
  documents: ClinicianDocumentRow[];
  integrations: {
    vitalsTelemetryConfigured: boolean;
    diagnosticImagingConfigured: boolean;
    aiAssistantConfigured: boolean;
    liveRoutingConfigured: boolean;
    externalMessagingConfigured: boolean;
  };
}

export interface ClinicianPacketDetailPayload {
  packet: ClinicianPacketSummary;
  versions: Array<{
    id: string;
    version_number: number;
    information_provenance: string;
    summary_payload: Record<string, unknown>;
    change_reason: string;
    requires_reacknowledgement: boolean;
    created_at: string;
    author_name: string | null;
  }>;
  reviews: Array<{
    id: string;
    referral_packet_version_id: string;
    version_number: number;
    review_outcome: string;
    review_note: string | null;
    reviewed_at: string;
    reviewer_name: string;
  }>;
  clarifications: Array<{
    id: string;
    question: string;
    response_text: string | null;
    status: string;
    requested_at: string;
    responded_at: string | null;
    requester_name: string;
  }>;
  decisions: Array<{
    id: string;
    decision: string;
    decline_reason_code: string | null;
    reason_detail: string | null;
    conditions_note: string | null;
    acknowledged_version_number: number;
    decided_at: string;
    hospital_name: string;
    decided_by_name: string;
  }>;
  notes: ClinicianNoteRow[];
  documents: ClinicianDocumentRow[];
  events: ClinicianTimelineEvent[];
  tokens: Array<{
    public_reference: string;
    token_state: string;
    version_number: number;
    created_at: string;
    expires_at: string;
  }>;
  deterministicSummary: {
    engineMode: string;
    aiProviderConfigured: boolean;
    disclaimer: string;
    packetStatus: string;
    noteCount: number;
    verifiedItems: string[];
    missingItems: string[];
    alerts: string[];
  };
}

export async function fetchClinicianOverviewApi(
  signal?: AbortSignal
): Promise<ClinicianOverviewPayload> {
  const res = await apiGet<ClinicianOverviewPayload>('/clinicians/me/overview', signal);
  return res.data;
}

export async function fetchClinicianPacketDetailApi(
  referralId: string,
  signal?: AbortSignal
): Promise<ClinicianPacketDetailPayload> {
  const res = await apiGet<ClinicianPacketDetailPayload>(
    `/clinicians/packets/${encodeURIComponent(referralId)}`,
    signal
  );
  return res.data;
}

export async function addClinicianNoteApi(
  referralId: string,
  body: string,
  idempotencyKey?: string
) {
  const res = await apiPost<{ deduplicated?: boolean; note: ClinicianNoteRow }>(
    `/clinicians/packets/${encodeURIComponent(referralId)}/notes`,
    { body, ...(idempotencyKey ? { idempotencyKey } : {}) }
  );
  return res.data;
}

export async function requestClinicianClarificationApi(referralId: string, question: string) {
  const res = await apiPost(
    `/clinicians/packets/${encodeURIComponent(referralId)}/clarification`,
    { question }
  );
  return res.data;
}

export async function submitClinicianReviewApi(
  referralId: string,
  payload: {
    outcome: 'APPROVED' | 'NEEDS_REVISION' | 'AWAITING_REVIEW';
    reviewNote: string;
    packetVersionNumber?: number;
    expectedReferralVersion?: number;
    idempotencyKey?: string;
  }
) {
  const res = await apiPost<{
    deduplicated?: boolean;
    review: { id: string; review_outcome: string; version_number: number; reviewed_at: string };
    notice: string;
  }>(`/clinicians/packets/${encodeURIComponent(referralId)}/review`, payload);
  return res.data;
}

export interface HandoverSummaryPayload {
  generatedAt: string;
  disclaimer: string;
  missionId: string;
  missionCode: string;
  missionState: string;
  referralId: string;
  referralStatus: string;
  receivingHospital: { id: string; name: string } | null;
  milestones: {
    referralAccepted: boolean;
    ambulanceArrived: boolean;
    handoverRecorded: boolean;
    admissionRecorded: boolean;
  };
  clinicalFacts: {
    patientReference: string;
    patientDisplayName: string;
    incidentCategory: string;
    reportedSeverity: string;
    allergies: string;
    medicationHistory: string;
    requiredCapabilityCode: string;
    clinicalPriorityBasis: string;
    coordinationNotes: string;
    locationLabel: string;
  };
  transport: {
    vehicleCode: string;
    assignmentStatus: string;
    hasGpsLocation: boolean;
    lastLocationAt: string;
    etaMinSeconds: number | null;
    etaMaxSeconds: number | null;
    etaSource: string;
    isSimulatedEta: boolean;
  } | null;
  preliminaryCareOffer: {
    id: string;
    version_number: number;
    status: string;
    proposed_care_pathway: string;
    preparation_status: string;
    readiness_state: string;
    is_clinical_order: false;
  } | null;
  handoverRecords: Array<{
    id: string;
    handover_status: string;
    exception_reason: string | null;
    handover_notes: string | null;
    handed_over_at: string;
  }>;
}

export async function fetchHandoverSummaryApi(
  referralId: string,
  signal?: AbortSignal
): Promise<HandoverSummaryPayload> {
  const res = await apiGet<HandoverSummaryPayload>(
    `/clinicians/packets/${encodeURIComponent(referralId)}/handover-summary`,
    signal
  );
  return res.data;
}

export async function recordClinicalHandoverApi(
  referralId: string,
  payload: {
    handoverStatus: 'ACKNOWLEDGED' | 'EXCEPTION_HANDOVER';
    handoverNotes?: string;
    exceptionReason?: string;
  }
) {
  const res = await apiPost<{
    handover: { id: string; handover_status: string; handed_over_at: string };
    notice: string;
  }>(`/clinicians/packets/${encodeURIComponent(referralId)}/handover`, payload);
  return res.data;
}

// -----------------------------------------------------------------------------
// Phase 02/03 — Clinician Specialties, Affiliations, Schedules, On-Call & Leave
// -----------------------------------------------------------------------------
export interface ClinicianSpecialtyDto {
  id: string;
  specialty_id: string;
  specialty_code: string;
  specialty_name: string;
  description: string | null;
  is_primary: boolean;
  verification_status: string;
  source_type: string;
  is_demo: boolean;
  is_synthetic: boolean;
}

export interface ClinicianCredentialDetailDto {
  id: string;
  credential_code: string;
  issuing_body: string | null;
  qualification_title: string | null;
  awarding_institution: string | null;
  qualification_category: string | null;
  specialty_id: string | null;
  specialty_name: string | null;
  verification_state: string;
  issued_at: string | null;
  expires_at: string | null;
  verified_at: string | null;
  source_type: string | null;
  revoked_at: string | null;
}

export interface ClinicianAffiliationDto {
  id: string;
  hospital_id: string;
  hospital_name: string;
  facility_code: string;
  department_id: string | null;
  department_name: string | null;
  affiliation_type: string;
  status: string;
  verification_status: string;
  is_demo: boolean;
  is_synthetic: boolean;
}

export interface ClinicianScheduleDto {
  id: string;
  hospital_id: string;
  hospital_name: string;
  department_name: string | null;
  duty_start: string;
  duty_end: string;
  duty_type: string;
  schedule_status: string;
  is_demo: boolean;
  is_synthetic: boolean;
}

export interface ClinicianOnCallDto {
  id: string;
  hospital_id: string;
  hospital_name: string;
  department_name: string | null;
  on_call_start: string;
  on_call_end: string;
  on_call_role: string;
  escalation_priority: number;
  assignment_status: string;
  is_demo: boolean;
  is_synthetic: boolean;
}

export interface ClinicianLeaveDto {
  id: string;
  leave_category: string;
  leave_start: string;
  leave_end: string;
  approval_status: string;
  notes: string | null;
  is_demo: boolean;
  is_synthetic: boolean;
}

export async function fetchMyClinicianSpecialtiesApi(signal?: AbortSignal) {
  const res = await apiGet<{ clinicianProfileId: string; specialties: ClinicianSpecialtyDto[] }>(
    '/clinicians/me/specialties',
    signal
  );
  return res.data;
}

export async function fetchMyClinicianCredentialsApi(signal?: AbortSignal) {
  const res = await apiGet<{
    clinicianProfileId: string;
    credentials: ClinicianCredentialDetailDto[];
  }>('/clinicians/me/credentials', signal);
  return res.data;
}

export async function fetchMyClinicianAffiliationsApi(signal?: AbortSignal) {
  const res = await apiGet<{ clinicianProfileId: string; affiliations: ClinicianAffiliationDto[] }>(
    '/clinicians/me/affiliations',
    signal
  );
  return res.data;
}

export async function fetchMyClinicianSchedulesApi(signal?: AbortSignal) {
  const res = await apiGet<{
    clinicianProfileId: string;
    isLivePresenceVerified: boolean;
    presenceNote: string;
    schedules: ClinicianScheduleDto[];
  }>('/clinicians/me/schedules', signal);
  return res.data;
}

export async function fetchMyClinicianOnCallApi(signal?: AbortSignal) {
  const res = await apiGet<{
    clinicianProfileId: string;
    isLivePresenceVerified: boolean;
    onCallRosters: ClinicianOnCallDto[];
  }>('/clinicians/me/on-call', signal);
  return res.data;
}

export async function fetchMyClinicianLeaveApi(signal?: AbortSignal) {
  const res = await apiGet<{ clinicianProfileId: string; leaveRecords: ClinicianLeaveDto[] }>(
    '/clinicians/me/leave',
    signal
  );
  return res.data;
}
