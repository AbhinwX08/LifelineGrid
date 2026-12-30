import { apiDelete, apiGet, apiPatch, apiPost } from './http-client';

export interface PatientProfileRecord {
  id: string;
  patient_ref_code: string;
  display_name: string;
  contact_reference: string | null;
  preferred_language: string;
  coordination_notes: string | null;
  affordability_preference: 'PUBLIC' | 'LOW_COST' | 'INSURED' | 'ANY' | null;
  consent_version: string;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
}

export interface EmergencyContactRecord {
  id: string;
  contact_name: string;
  relationship: string;
  contact_reference: string;
  preferred_language: string;
  is_primary: boolean;
  created_at: string;
}

export interface NearbyHospitalRecord {
  id: string;
  facilityCode: string;
  name: string;
  facilityType: string;
  addressLine: string;
  jurisdictionCode: string;
  latitude: number | null;
  longitude: number | null;
  operatingStatus: string;
  affordabilityBand: string | null;
  verificationStatus: string;
  verificationTimestamp: string | null;
  statusReason: string | null;
  distanceKm: number | null;
  distanceSource: 'HAVERSINE_STRAIGHT_LINE' | 'UNAVAILABLE';
  rating: null;
  capabilities: Array<{
    code: string;
    name: string;
    category: string;
    verificationState: string;
    lastVerifiedAt: string | null;
  }>;
}

export interface PatientNotificationRecord {
  id: string;
  title: string;
  message: string;
  channel: string;
  status: string;
  created_at: string;
}

export async function fetchPatientProfileApi(signal?: AbortSignal): Promise<PatientProfileRecord | null> {
  const res = await apiGet<{ profile: PatientProfileRecord | null }>('/patients/me/profile', signal);
  return res.data.profile;
}

export async function updatePatientProfileApi(payload: {
  displayName?: string;
  contactReference?: string | null;
  preferredLanguage?: string;
  coordinationNotes?: string | null;
  affordabilityPreference?: 'PUBLIC' | 'LOW_COST' | 'INSURED' | 'ANY' | null;
}): Promise<PatientProfileRecord> {
  const res = await apiPatch<{ profile: PatientProfileRecord }>('/patients/me/profile', payload);
  return res.data.profile;
}

export async function fetchEmergencyContactsApi(signal?: AbortSignal): Promise<EmergencyContactRecord[]> {
  const res = await apiGet<{ contacts: EmergencyContactRecord[] }>('/patients/me/contacts', signal);
  return res.data.contacts;
}

export async function createEmergencyContactApi(payload: {
  contactName: string;
  relationship: string;
  contactReference: string;
  preferredLanguage?: string;
  isPrimary?: boolean;
}): Promise<EmergencyContactRecord> {
  const res = await apiPost<{ contact: EmergencyContactRecord }>('/patients/me/contacts', payload);
  return res.data.contact;
}

export async function updateEmergencyContactApi(
  contactId: string,
  payload: { isPrimary?: boolean; contactName?: string; relationship?: string; contactReference?: string }
): Promise<EmergencyContactRecord> {
  const res = await apiPatch<{ contact: EmergencyContactRecord }>(
    `/patients/me/contacts/${contactId}`,
    payload
  );
  return res.data.contact;
}

export async function deleteEmergencyContactApi(contactId: string): Promise<void> {
  await apiDelete(`/patients/me/contacts/${contactId}`);
}

export async function fetchNearbyHospitalsApi(
  coords?: { lat: number; lng: number } | null,
  signal?: AbortSignal
): Promise<{ hospitals: NearbyHospitalRecord[]; locationProvided: boolean; routingNote: string }> {
  const qs =
    coords && Number.isFinite(coords.lat) && Number.isFinite(coords.lng)
      ? `?lat=${encodeURIComponent(coords.lat)}&lng=${encodeURIComponent(coords.lng)}`
      : '';
  const res = await apiGet<{
    hospitals: NearbyHospitalRecord[];
    locationProvided: boolean;
    routingNote: string;
  }>(`/patients/nearby-hospitals${qs}`, signal);
  return res.data;
}

export async function fetchPatientNotificationsApi(signal?: AbortSignal): Promise<{
  notifications: PatientNotificationRecord[];
  deliveryMode: string;
}> {
  const res = await apiGet<{
    notifications: PatientNotificationRecord[];
    deliveryMode: string;
  }>('/referrals/notifications/me', signal);
  return res.data;
}

export interface PatientMissionTrackingDto {
  missionId: string;
  missionCode: string;
  statusLabel: string;
  ambulanceAssigned: boolean;
  ambulanceReference: string | null;
  ambulanceAssignmentStatus: string | null;
  hospitalSelectionStatus: string;
  confirmedReceivingHospital: string | null;
  location: {
    latitude: number | null;
    longitude: number | null;
    lastUpdatedAt: string | null;
    freshness: 'LIVE' | 'RECENT' | 'AGING' | 'STALE' | 'UNAVAILABLE' | 'UNKNOWN';
    ageSeconds: number | null;
    isLive: boolean;
    explanation: string;
  };
  eta: {
    available: boolean;
    etaMinSeconds: number | null;
    etaMaxSeconds: number | null;
    isSimulated: boolean;
    note: string;
  };
  timeline: Array<{ label: string; occurredAt: string }>;
  shareLinks: Array<{
    id: string;
    scope: string;
    expiresAt: string;
    revokedAt: string | null;
    active: boolean;
    createdAt: string;
  }>;
  lastSyncedAt: string;
  disclaimer: string;
}

export interface PatientNotificationPreferencesDto {
  preferences: {
    in_app_enabled: boolean;
    sms_enabled: boolean;
    email_enabled: boolean;
    preferred_language: string;
    updated_at: string | null;
  };
  channels: {
    inApp: string;
    email: string;
    sms: string;
    push: string;
  };
  note: string;
}

export async function fetchPatientMissionTrackingApi(
  missionId: string,
  signal?: AbortSignal
): Promise<PatientMissionTrackingDto> {
  const res = await apiGet<PatientMissionTrackingDto>(`/patients/me/missions/${missionId}/tracking`, signal);
  return res.data;
}

export async function createPatientShareLinkApi(missionId: string, ttlHours = 24) {
  const res = await apiPost<{
    tokenId: string;
    missionCode: string;
    shareToken: string;
    scope: string;
    expiresAt: string;
  }>(`/patients/me/missions/${missionId}/share-link`, { ttlHours });
  return res.data;
}

export async function revokePatientShareLinkApi(tokenId: string) {
  const res = await apiPost<{ tokenId: string; revoked: boolean }>(
    `/patients/me/share-links/${tokenId}/revoke`,
    {}
  );
  return res.data;
}

export async function updateContactConsentApi(
  contactId: string,
  scopes: string[],
  status: 'GRANTED' | 'REVOKED'
) {
  const res = await apiPost<{ contactId: string; status: string }>(
    `/patients/me/contacts/${contactId}/consent`,
    { scopes, status }
  );
  return res.data;
}

export async function fetchNotificationPreferencesApi(
  signal?: AbortSignal
): Promise<PatientNotificationPreferencesDto> {
  const res = await apiGet<PatientNotificationPreferencesDto>(
    '/patients/me/notification-preferences',
    signal
  );
  return res.data;
}

export async function updateNotificationPreferencesApi(payload: {
  inAppEnabled?: boolean;
  smsEnabled?: boolean;
  emailEnabled?: boolean;
  preferredLanguage?: string;
}) {
  const res = await apiPatch<{ preferences: PatientNotificationPreferencesDto['preferences'] }>(
    '/patients/me/notification-preferences',
    payload
  );
  return res.data;
}

// -----------------------------------------------------------------------------
// Phase 02/03 — Patient Clinical History & Summary APIs
// -----------------------------------------------------------------------------
export type ClinicalHistoryCategory =
  | 'allergies'
  | 'conditions'
  | 'medications'
  | 'procedures'
  | 'immunizations'
  | 'family-history';

export interface ActiveAllergySummary {
  id: string;
  allergenName: string;
  severity: string | null;
  verificationStatus: string;
  isDemo: boolean;
  isSynthetic: boolean;
}

export interface PatientClinicalSummaryDto {
  patientProfileId: string;
  patientRefCode: string | null;
  careMissionId: string | null;
  noKnownAllergy: boolean;
  activeAllergies: ActiveAllergySummary[];
  counts: {
    activeAllergies: number;
    activeConditions: number;
    activeMedications: number;
    procedures: number;
    immunizations: number;
    familyHistory: number;
  };
  socialHistoryAvailable: boolean;
  socialHistoryNote: string;
  disclaimer: string;
}

export interface ClinicalHistoryEntryRow {
  id: string;
  allergen_name?: string;
  condition_name?: string;
  medication_name?: string;
  procedure_name?: string;
  vaccine_name?: string;
  relationship?: string;
  severity?: string | null;
  clinical_status?: string;
  medication_status?: string;
  procedure_status?: string;
  relevance_status?: string;
  verification_status?: string;
  source_type?: string;
  dosage?: string | null;
  route?: string | null;
  frequency?: string | null;
  reaction_description?: string | null;
  recorded_at?: string;
  is_demo?: boolean;
  is_synthetic?: boolean;
  notes?: string | null;
}

export interface PatientClinicalHistoryCategoryDto {
  patientProfileId: string;
  category: ClinicalHistoryCategory;
  pagination: { limit: number; offset: number; returned: number };
  items: ClinicalHistoryEntryRow[];
  socialHistoryAvailable: boolean;
}

export async function fetchMyClinicalSummaryApi(
  signal?: AbortSignal
): Promise<PatientClinicalSummaryDto> {
  const res = await apiGet<PatientClinicalSummaryDto>('/patients/me/clinical-summary', signal);
  return res.data;
}

export async function fetchMyClinicalHistoryCategoryApi(
  category: ClinicalHistoryCategory,
  options: { limit?: number; offset?: number } = {},
  signal?: AbortSignal
): Promise<PatientClinicalHistoryCategoryDto> {
  const qs = new URLSearchParams({
    category,
    limit: String(options.limit ?? 20),
    offset: String(options.offset ?? 0),
  });
  const res = await apiGet<PatientClinicalHistoryCategoryDto>(
    `/patients/me/clinical-history?${qs.toString()}`,
    signal
  );
  return res.data;
}

export async function fetchPatientClinicalSummaryApi(
  patientProfileId: string,
  signal?: AbortSignal
): Promise<PatientClinicalSummaryDto> {
  const res = await apiGet<PatientClinicalSummaryDto>(
    `/patients/${encodeURIComponent(patientProfileId)}/clinical-summary`,
    signal
  );
  return res.data;
}

export async function fetchPatientClinicalHistoryCategoryApi(
  patientProfileId: string,
  category: ClinicalHistoryCategory,
  options: { limit?: number; offset?: number } = {},
  signal?: AbortSignal
): Promise<PatientClinicalHistoryCategoryDto> {
  const qs = new URLSearchParams({
    category,
    limit: String(options.limit ?? 20),
    offset: String(options.offset ?? 0),
  });
  const res = await apiGet<PatientClinicalHistoryCategoryDto>(
    `/patients/${encodeURIComponent(patientProfileId)}/clinical-history?${qs.toString()}`,
    signal
  );
  return res.data;
}
