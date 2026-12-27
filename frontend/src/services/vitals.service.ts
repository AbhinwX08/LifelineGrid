import { apiGet, apiPost } from './http-client';

export type VitalSourceType =
  | 'REAL_DEVICE'
  | 'MANUAL_ENTRY'
  | 'CLINICAL_RECORD'
  | 'SIMULATED_DEMO'
  | 'UNAVAILABLE';

export type VitalFreshnessState = 'CURRENT' | 'DELAYED' | 'STALE' | 'UNAVAILABLE';
export type VitalRangeKey = '1h' | '6h' | '12h' | '24h' | '7d';

export interface SparklinePoint {
  recordedAt: string;
  value: number | null;
  secondaryValue?: number | null;
}

export interface MetricSummaryCard {
  key: 'heart_rate_bpm' | 'spo2_pct' | 'blood_pressure' | 'temperature_c' | 'respiratory_rate';
  label: string;
  unit: string;
  value: number | null;
  secondaryValue: number | null;
  previousValue: number | null;
  previousSecondaryValue: number | null;
  delta: number | null;
  recordedAt: string | null;
  receivedAt: string | null;
  sourceType: VitalSourceType;
  sourceReference: string | null;
  freshness: VitalFreshnessState;
  qualityStatus: string;
  isSimulated: boolean;
  sparkline: SparklinePoint[];
  thresholdNotice: string | null;
}

export interface SimulatorStatusInfo {
  enabled: boolean;
  intervalMs: number;
  active: boolean;
  label: string;
}

export interface PatientVitalsLatestPayload {
  patientProfileId: string;
  patientRefCode: string | null;
  patientDisplayName: string;
  careMissionId: string | null;
  careMissionCode: string | null;
  hasReadings: boolean;
  overallFreshness: VitalFreshnessState;
  lastRecordedAt: string | null;
  lastSyncAt: string | null;
  sourceType: VitalSourceType;
  connectionStatus: string;
  isSimulatedDemo: boolean;
  disclaimer: string;
  simulator: SimulatorStatusInfo;
  metrics: {
    heartRate: MetricSummaryCard;
    spo2: MetricSummaryCard;
    bloodPressure: MetricSummaryCard;
    temperature: MetricSummaryCard;
    respiratoryRate: MetricSummaryCard;
  };
  bloodGlucoseMgdl: number | null;
}

export interface DispatcherVitalsCoordinationPayload {
  careMissionId: string;
  careMissionCode: string;
  patientProfileId: string | null;
  minimizedForRole: 'DISPATCHER';
  hasReadings: boolean;
  overallFreshness: VitalFreshnessState;
  lastRecordedAt: string | null;
  sourceType: VitalSourceType;
  isSimulatedDemo: boolean;
  alertFlag: boolean;
  alertSummary: string | null;
  note: string;
}

export interface VitalHistoryObservation {
  id: string;
  careMissionId: string | null;
  heartRateBpm: number | null;
  spo2Pct: number | null;
  systolicMmhg: number | null;
  diastolicMmhg: number | null;
  respiratoryRate: number | null;
  temperatureC: number | null;
  bloodGlucoseMgdl: number | null;
  qualityStatus: string;
  sourceType: VitalSourceType;
  sourceReference: string | null;
  isSimulated: boolean;
  alertFlag: boolean;
  alertSummary: string | null;
  recordedAt: string;
  receivedAt: string;
  freshness: VitalFreshnessState;
}

export interface PatientVitalsHistoryPayload {
  patientProfileId: string | null;
  range: VitalRangeKey;
  sourceFilter: string;
  total: number;
  observations: VitalHistoryObservation[];
}

export interface ManualVitalInput {
  heartRateBpm?: number | null;
  spo2Pct?: number | null;
  systolicMmhg?: number | null;
  diastolicMmhg?: number | null;
  respiratoryRate?: number | null;
  temperatureC?: number | null;
  bloodGlucoseMgdl?: number | null;
  sourceReference?: string;
}

export interface AdminVitalsOversightPayload {
  simulator: SimulatorStatusInfo;
  totalObservations: number;
  latestObservationAt: string | null;
  bySourceType: Array<{ sourceType: string; count: number }>;
  registeredSources: Array<{
    sourceType: string;
    sourceName: string;
    connectionStatus: string;
    lastSyncAt: string | null;
    count: number;
  }>;
}

export function isDispatcherVitalsPayload(
  payload: PatientVitalsLatestPayload | DispatcherVitalsCoordinationPayload | null
): payload is DispatcherVitalsCoordinationPayload {
  return Boolean(payload && 'minimizedForRole' in payload && payload.minimizedForRole === 'DISPATCHER');
}

export async function fetchMyLatestVitalsApi(
  signal?: AbortSignal
): Promise<PatientVitalsLatestPayload> {
  const res = await apiGet<PatientVitalsLatestPayload>('/vitals/me/latest', signal);
  return res.data;
}

export async function fetchMyVitalsHistoryApi(
  range: VitalRangeKey = '24h',
  source = 'ALL',
  signal?: AbortSignal
): Promise<PatientVitalsHistoryPayload> {
  const res = await apiGet<PatientVitalsHistoryPayload>(
    `/vitals/me/history?range=${encodeURIComponent(range)}&source=${encodeURIComponent(source)}`,
    signal
  );
  return res.data;
}

export async function recordMyManualVitalApi(
  payload: ManualVitalInput
): Promise<{ observation: Record<string, unknown> }> {
  const res = await apiPost<{ observation: Record<string, unknown> }>(
    '/vitals/me/manual',
    payload
  );
  return res.data;
}

export async function fetchMissionVitalsLatestApi(
  missionId: string,
  signal?: AbortSignal
): Promise<PatientVitalsLatestPayload | DispatcherVitalsCoordinationPayload> {
  const res = await apiGet<PatientVitalsLatestPayload | DispatcherVitalsCoordinationPayload>(
    `/vitals/missions/${encodeURIComponent(missionId)}/latest`,
    signal
  );
  return res.data;
}

export async function fetchMissionVitalsHistoryApi(
  missionId: string,
  range: VitalRangeKey = '24h',
  signal?: AbortSignal
): Promise<PatientVitalsHistoryPayload> {
  const res = await apiGet<PatientVitalsHistoryPayload>(
    `/vitals/missions/${encodeURIComponent(missionId)}/history?range=${encodeURIComponent(range)}`,
    signal
  );
  return res.data;
}

export async function fetchVitalsOversightApi(
  signal?: AbortSignal
): Promise<AdminVitalsOversightPayload> {
  const res = await apiGet<AdminVitalsOversightPayload>('/vitals/sources/oversight', signal);
  return res.data;
}
