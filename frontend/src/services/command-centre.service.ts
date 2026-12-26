import { apiGet } from './http-client';

export type GuardSeverity = 'NONE' | 'ADVISORY' | 'WARNING' | 'CRITICAL_GAP';

export interface CommandDistrictCoverage {
  zoneId: string;
  zoneCode: string;
  zoneName: string;
  zoneType: string;
  jurisdictionCode: string;
  crossDistrictSupportAllowed: boolean;
  registeredCount: number;
  operationallyAvailableCount: number;
  committedCount: number;
  suspendedOrOosCount: number;
  verifiedEligibleCount: number;
  minReserveUnits: number;
  reserveMargin: number;
  coverageStatus: 'ADEQUATE' | 'AT_MINIMUM' | 'BELOW_RESERVE' | 'NO_ELIGIBLE_UNITS';
  guardSeverity: GuardSeverity;
}

export interface CommandCentreOverview {
  dataOrigin: 'DATABASE_SYNTHETIC_DEMO';
  capturedAt: string;
  scopeJurisdictions: string[];
  kpis: {
    totalRegisteredAmbulances: number;
    operationallyAvailableAmbulances: number;
    verifiedReadyAmbulances: number;
    staleEvidenceAmbulances: number;
    suspendedOrOosAmbulances: number;
    activeMissions: number;
    pendingHospitalReferrals: number;
    acceptedHospitalReferrals: number;
    escalatedMissions: number;
    familySecondReferralRequests: number;
    districtCoverageWarnings: number;
    latestDataUpdateAt: string | null;
  };
  districts: CommandDistrictCoverage[];
}

export interface MapAmbulance {
  id: string;
  vehicleCode: string;
  operatorName: string;
  ambulanceTypeCode: string;
  zoneId: string;
  zoneCode: string;
  zoneName: string;
  operationalStatus: string;
  readinessState: string;
  trustnetState: string;
  isVerifiedReady: boolean;
  assignedMissionCode: string | null;
  capabilities: string[];
  latitude: number | null;
  longitude: number | null;
  locationProvenance: 'SIMULATED_LOCATION' | 'MISSING_COORDINATES';
  lastUpdatedAt: string | null;
}

export interface MapHospital {
  id: string;
  facilityCode: string;
  name: string;
  facilityType: string;
  zoneCode: string;
  zoneName: string;
  operatingStatus: string;
  trustnetState: string;
  verifiedCapabilities: string[];
  reportedCapabilities: string[];
  capacityConfirmationState: 'CONFIRMED_AVAILABLE' | 'CONSTRAINED' | 'DIVERTING' | 'UNCONFIRMED';
  activePendingReferrals: number;
  acceptedReferrals: number;
  latitude: number | null;
  longitude: number | null;
  locationProvenance: 'SIMULATED_LOCATION' | 'MISSING_COORDINATES';
  lastUpdatedAt: string | null;
}

export interface MapMission {
  id: string;
  missionCode: string;
  currentState: string;
  canonicalStage: string;
  zoneCode: string;
  zoneName: string;
  locationLabel: string;
  locationConfidence: string;
  assignedAmbulanceCode: string | null;
  receivingHospitalName: string | null;
  referralStatus: string | null;
  etaMinSeconds: number | null;
  etaMaxSeconds: number | null;
  etaSource: string | null;
  isSimulatedEta: boolean;
  hasActiveEscalation: boolean;
  latitude: number | null;
  longitude: number | null;
  locationProvenance: 'SIMULATED_LOCATION' | 'MISSING_COORDINATES';
  lastEventAt: string | null;
}

export interface CommandCentreMapData {
  dataOrigin: 'DATABASE_SYNTHETIC_DEMO';
  capturedAt: string;
  mapProvider: {
    mode: string;
    styleUrlConfigured: boolean;
    tilesNotice: string;
  };
  bounds: {
    minLat: number;
    maxLat: number;
    minLng: number;
    maxLng: number;
  };
  zones: Array<{
    zoneId: string;
    zoneCode: string;
    zoneName: string;
    guardSeverity: GuardSeverity;
    coverageStatus: CommandDistrictCoverage['coverageStatus'];
    verifiedEligibleCount: number;
    minReserveUnits: number;
  }>;
  ambulances: MapAmbulance[];
  hospitals: MapHospital[];
  missions: MapMission[];
}

export async function fetchCommandCentreOverviewApi(
  signal?: AbortSignal
): Promise<CommandCentreOverview> {
  const res = await apiGet<CommandCentreOverview>('/command-centre/overview', signal);
  return res.data;
}

export async function fetchCommandCentreMapApi(
  zoneCode?: string,
  signal?: AbortSignal
): Promise<CommandCentreMapData> {
  const qs = zoneCode ? `?zoneCode=${encodeURIComponent(zoneCode)}` : '';
  const res = await apiGet<CommandCentreMapData>(`/command-centre/map${qs}`, signal);
  return res.data;
}

export type TrendPeriod = 'Weekly' | 'Monthly' | 'Yearly';

export interface OperationalTrendSeries {
  key: string;
  title: string;
  unit: string;
  definition: string;
  labels: string[];
  data: number[];
  total: number;
  peak: number;
  sourceTable: string;
}

export interface OperationalTrendsPayload {
  period: TrendPeriod;
  dataOrigin: 'DATABASE_SYNTHETIC_DEMO';
  timeZone: 'UTC';
  capturedAt: string;
  metrics: {
    missionsCreated: OperationalTrendSeries;
    referralsAccepted: OperationalTrendSeries;
    trustnetActivity: OperationalTrendSeries;
  };
  referralAcceptance: {
    acceptedCount: number;
    totalCount: number;
    declinedCount: number;
    pendingCount: number;
    ratePercent: number | null;
    denominatorRule: string;
  };
}

export async function fetchCommandCentreTrendsApi(
  period: TrendPeriod,
  signal?: AbortSignal
): Promise<OperationalTrendsPayload> {
  const res = await apiGet<OperationalTrendsPayload>(
    `/command-centre/trends?period=${encodeURIComponent(period)}`,
    signal
  );
  return res.data;
}
