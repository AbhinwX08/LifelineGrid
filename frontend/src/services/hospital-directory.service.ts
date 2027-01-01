import { apiGet } from './http-client';

export interface HospitalDirectoryCapability {
  code: string;
  name: string;
  verificationState: string;
}

export interface HospitalDirectoryItemDto {
  id: string;
  facilityCode: string;
  name: string;
  facilityType: string;
  organizationId: string;
  orgCode: string;
  addressLine: string;
  jurisdictionCode: string;
  operatingStatus: string;
  affordabilityBand: string | null;
  infoSource: string | null;
  isDemo: boolean;
  lastUpdatedAt: string | null;
  trustnetStatus: string;
  trustnetExpiry: string | null;
  capabilities: HospitalDirectoryCapability[];
  edCapacity: {
    totalBeds: number | null;
    availableBeds: number | null;
    criticalCareBedsAvailable: number | null;
    capacityStatus: string | null;
    verificationState: string | null;
    observedAt: string | null;
    expiresAt: string | null;
    isStale: boolean;
    ledgerConfigured: boolean;
  };
  referralsSummary: {
    pending: number;
    needsClarification: number;
    accepted: number;
    declined: number;
    handoverAcknowledged: number;
    total: number;
  };
  hasActiveDemoAccount: boolean;
  demoEmail: string | null;
  demoCoordinatorName: string | null;
  isAuthorizedForCurrentUser: boolean;
}

export interface HospitalDirectoryPayload {
  capturedAt: string;
  demoModeEnabled: boolean;
  totalCount: number;
  hospitals: HospitalDirectoryItemDto[];
  dataProvenance: string;
}

export async function fetchHospitalDirectoryApi(
  signal?: AbortSignal
): Promise<HospitalDirectoryPayload> {
  const res = await apiGet<HospitalDirectoryPayload>('/hospitals/directory', signal);
  return res.data;
}

export async function fetchHospitalDirectoryItemApi(
  facilityCode: string,
  signal?: AbortSignal
): Promise<{
  capturedAt: string;
  demoModeEnabled: boolean;
  hospital: HospitalDirectoryItemDto;
}> {
  const res = await apiGet<{
    capturedAt: string;
    demoModeEnabled: boolean;
    hospital: HospitalDirectoryItemDto;
  }>(`/hospitals/directory/${encodeURIComponent(facilityCode)}`, signal);
  return res.data;
}
