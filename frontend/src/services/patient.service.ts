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
