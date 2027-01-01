import type { DatabaseClient } from '../../config/database.js';
import { AppError } from '../../common/errors/app-error.js';
import type { AuthenticatedPrincipal } from '../../common/types/roles.js';
import { env } from '../../config/env.js';
import { enqueueDomainEvent } from '../events/domain-outbox.service.js';
import { generateVitalSample } from '../simulation/vitals-engine.js';

export type VitalSourceType = 'REAL_DEVICE' | 'MANUAL_ENTRY' | 'CLINICAL_RECORD' | 'SIMULATED_DEMO';
export type VitalFreshnessState = 'CURRENT' | 'DELAYED' | 'STALE' | 'UNAVAILABLE';
export type VitalRangeKey = '1h' | '6h' | '12h' | '24h' | '7d';

export type CoreMetricKey =
  | 'heart_rate_bpm'
  | 'spo2_pct'
  | 'blood_pressure'
  | 'temperature_c'
  | 'respiratory_rate';

export interface MetricPolicy {
  key: CoreMetricKey;
  label: string;
  unit: string;
  currentMaxMinutes: number;
  delayedMaxMinutes: number;
}

export const METRIC_POLICIES: Record<CoreMetricKey, MetricPolicy> = {
  heart_rate_bpm: {
    key: 'heart_rate_bpm',
    label: 'Heart Rate',
    unit: 'BPM',
    currentMaxMinutes: 2,
    delayedMaxMinutes: 10,
  },
  spo2_pct: {
    key: 'spo2_pct',
    label: 'Blood Oxygen (SpO₂)',
    unit: '%',
    currentMaxMinutes: 2,
    delayedMaxMinutes: 10,
  },
  blood_pressure: {
    key: 'blood_pressure',
    label: 'Blood Pressure',
    unit: 'mmHg',
    currentMaxMinutes: 5,
    delayedMaxMinutes: 20,
  },
  temperature_c: {
    key: 'temperature_c',
    label: 'Body Temperature',
    unit: '°C',
    currentMaxMinutes: 15,
    delayedMaxMinutes: 60,
  },
  respiratory_rate: {
    key: 'respiratory_rate',
    label: 'Respiratory Rate',
    unit: 'breaths/min',
    currentMaxMinutes: 2,
    delayedMaxMinutes: 10,
  },
};

export const RANGE_HOURS: Record<VitalRangeKey, number> = {
  '1h': 1,
  '6h': 6,
  '12h': 12,
  '24h': 24,
  '7d': 168,
};

export const DEMO_VITALS_SOURCE_NAME = 'LifelineGrid Synthetic Demo Monitor';
export const DEMO_VITALS_DEVICE_ID = 'SIM-DEMO-KIRAN-24H';
export const DEMO_KIRAN_EMAIL = 'patient.kiran@demo.lifeline.test';
export const DEMO_KIRAN_MISSION_CODE = 'CM-TRI-2026-0105';

export interface VitalObservationRow {
  id: string;
  tenant_id: string;
  patient_profile_id: string | null;
  care_mission_id: string | null;
  device_id: string;
  scenario_code: string;
  tick_number: number;
  heart_rate_bpm: number | null;
  spo2_pct: number | null;
  systolic_mmhg: number | null;
  diastolic_mmhg: number | null;
  respiratory_rate: number | null;
  temperature_c: number | null;
  blood_glucose_mgdl: number | null;
  quality_status: string;
  alert_flag: boolean;
  alert_summary: string | null;
  is_simulated: boolean;
  source_type: VitalSourceType;
  source_reference: string | null;
  entered_by_user_id: string | null;
  recorded_at: string | Date;
  received_at: string | Date;
}

export interface SparklinePoint {
  recordedAt: string;
  value: number | null;
  secondaryValue?: number | null;
}

export interface MetricSummaryCard {
  key: CoreMetricKey;
  label: string;
  unit: string;
  value: number | null;
  secondaryValue: number | null; // Used for diastolic BP
  previousValue: number | null;
  previousSecondaryValue: number | null;
  delta: number | null;
  recordedAt: string | null;
  receivedAt: string | null;
  sourceType: VitalSourceType | 'UNAVAILABLE';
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
  sourceType: VitalSourceType | 'UNAVAILABLE';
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
  sourceType: VitalSourceType | 'UNAVAILABLE';
  isSimulatedDemo: boolean;
  alertFlag: boolean;
  alertSummary: string | null;
  note: string;
}

export function computeFreshness(
  recordedAt: string | Date | null | undefined,
  policy: MetricPolicy,
  nowMs = Date.now()
): VitalFreshnessState {
  if (!recordedAt) return 'UNAVAILABLE';
  const ts = recordedAt instanceof Date ? recordedAt.getTime() : new Date(recordedAt).getTime();
  if (!Number.isFinite(ts)) return 'UNAVAILABLE';
  const ageMinutes = (nowMs - ts) / 60_000;
  if (ageMinutes < 0) return 'CURRENT';
  if (ageMinutes <= policy.currentMaxMinutes) return 'CURRENT';
  if (ageMinutes <= policy.delayedMaxMinutes) return 'DELAYED';
  return 'STALE';
}

function toIso(v: string | Date | null | undefined): string | null {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function extractOrgIds(principal: AuthenticatedPrincipal): string[] {
  return Array.from(
    new Set(
      principal.memberships
        .map((m) => m.organizationId)
        .filter((id): id is string => Boolean(id))
    )
  );
}

/**
 * Resolves the active simulator status (never active in production).
 */
let simulatorActiveFlag = false;
export function setVitalsSimulatorActive(active: boolean): void {
  simulatorActiveFlag = active;
}

export function getVitalsSimulatorStatus(): SimulatorStatusInfo {
  const enabled = env.NODE_ENV !== 'production' && env.VITALS_SIMULATOR_ENABLED;
  const active = enabled && simulatorActiveFlag;
  return {
    enabled,
    intervalMs: env.VITALS_SIMULATOR_INTERVAL_MS,
    active,
    label: active
      ? `SIMULATED DEMO UPDATES ACTIVE (every ${Math.round(env.VITALS_SIMULATOR_INTERVAL_MS / 1000)}s)`
      : enabled
        ? 'SIMULATOR STANDBY'
        : 'SIMULATOR DISABLED',
  };
}

/**
 * Resolves patient_profile_id strictly for an authenticated PATIENT principal.
 */
export async function resolveOwnPatientProfile(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal
): Promise<{ id: string; patient_ref_code: string | null; display_name: string } | null> {
  const res = await db.query<{ id: string; patient_ref_code: string | null; display_name: string }>(
    `SELECT id, patient_ref_code, display_name
     FROM patient_profiles
     WHERE tenant_id = $1 AND user_id = $2
     LIMIT 1`,
    [principal.tenantId, principal.userId]
  );
  return res.rows[0] ?? null;
}

/**
 * Strict server-side authorization guard for patient vitals access.
 * Never trusts client-supplied patient IDs without verifying ownership or active care relationship.
 */
export async function assertCanAccessPatientVitals(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  patientProfileId: string
): Promise<{ patientProfileId: string; patientRefCode: string | null; displayName: string; careMissionId: string | null }> {
  const patientRes = await db.query<{
    id: string;
    tenant_id: string;
    user_id: string | null;
    patient_ref_code: string | null;
    display_name: string;
  }>(
    `SELECT id, tenant_id, user_id, patient_ref_code, display_name
     FROM patient_profiles
     WHERE id = $1
     LIMIT 1`,
    [patientProfileId]
  );
  const patient = patientRes.rows[0];
  if (!patient || patient.tenant_id !== principal.tenantId) {
    throw new AppError({
      statusCode: 404,
      code: 'PATIENT_NOT_FOUND',
      message: 'Patient record not found in your authorized tenant scope.',
    });
  }

  if (principal.role === 'PATIENT') {
    if (patient.user_id !== principal.userId) {
      throw new AppError({
        statusCode: 403,
        code: 'FORBIDDEN_PATIENT_DATA',
        message: 'Patients may only access their own health readings.',
      });
    }
    const mRes = await db.query<{ id: string }>(
      `SELECT id FROM care_missions
       WHERE tenant_id = $1 AND patient_profile_id = $2
       ORDER BY (CASE WHEN current_state IN ('CLOSED','CANCELLED','MISSION_COMPLETED','MISSION_CANCELLED') THEN 1 ELSE 0 END), created_at DESC
       LIMIT 1`,
      [principal.tenantId, patient.id]
    );
    return {
      patientProfileId: patient.id,
      patientRefCode: patient.patient_ref_code,
      displayName: patient.display_name,
      careMissionId: mRes.rows[0]?.id ?? null,
    };
  }

  if (principal.role === 'DISPATCHER' || principal.role === 'ADMIN') {
    throw new AppError({
      statusCode: 403,
      code: 'FORBIDDEN_FULL_VITALS_ACCESS',
      message:
        'Full patient health history is restricted to the patient and authorized care-team members. Use mission coordination summary or admin oversight endpoints.',
    });
  }

  // AMBULANCE_CREW, CLINICIAN, HOSPITAL must share an authorized Care Mission or referral.
  const orgIds = extractOrgIds(principal);
  const linkRes = await db.query<{ id: string }>(
    `SELECT DISTINCT cm.id
     FROM care_missions cm
     LEFT JOIN mission_participants mp ON mp.care_mission_id = cm.id
     LEFT JOIN referral_requests rr ON rr.care_mission_id = cm.id
     LEFT JOIN hospitals rh ON rh.id = rr.receiving_hospital_id
     WHERE cm.tenant_id = $1
       AND cm.patient_profile_id = $2
       AND (
         mp.user_id = $3
         OR (cardinality($4::uuid[]) > 0 AND (
           mp.organization_id = ANY($4::uuid[])
           OR rr.sending_organization_id = ANY($4::uuid[])
           OR rh.organization_id = ANY($4::uuid[])
         ))
       )
     ORDER BY cm.id
     LIMIT 1`,
    [principal.tenantId, patient.id, principal.userId, orgIds]
  );

  if (!linkRes.rows[0]) {
    throw new AppError({
      statusCode: 403,
      code: 'FORBIDDEN_NO_CARE_RELATIONSHIP',
      message: 'You are not authorized to access vitals for this patient.',
    });
  }

  return {
    patientProfileId: patient.id,
    patientRefCode: patient.patient_ref_code,
    displayName: patient.display_name,
    careMissionId: linkRes.rows[0].id,
  };
}

/**
 * Verifies principal can access a specific Care Mission's vitals context.
 */
export async function assertCanAccessMissionVitals(
  db: DatabaseClient,
  principal: AuthenticatedPrincipal,
  missionId: string
): Promise<{
  missionId: string;
  missionCode: string;
  patientProfileId: string | null;
  patientRefCode: string | null;
  patientDisplayName: string;
}> {
  const missionRes = await db.query<{
    id: string;
    tenant_id: string;
    mission_code: string;
    patient_profile_id: string | null;
    patient_ref_code: string | null;
    patient_display_name: string | null;
    patient_user_id: string | null;
    requester_user_id: string | null;
  }>(
    `SELECT cm.id, cm.tenant_id, cm.mission_code, cm.patient_profile_id,
            pp.patient_ref_code, pp.display_name AS patient_display_name, pp.user_id AS patient_user_id,
            er.requester_user_id
     FROM care_missions cm
     LEFT JOIN patient_profiles pp ON pp.id = cm.patient_profile_id
     LEFT JOIN emergency_requests er ON er.id = cm.emergency_request_id
     WHERE cm.id = $1
     LIMIT 1`,
    [missionId]
  );
  const m = missionRes.rows[0];
  if (!m || m.tenant_id !== principal.tenantId) {
    throw new AppError({
      statusCode: 404,
      code: 'MISSION_NOT_FOUND',
      message: 'Care Mission not found.',
    });
  }

  if (principal.role === 'DISPATCHER' || principal.role === 'ADMIN') {
    return {
      missionId: m.id,
      missionCode: m.mission_code,
      patientProfileId: m.patient_profile_id,
      patientRefCode: m.patient_ref_code,
      patientDisplayName: m.patient_display_name ?? 'Demo Patient',
    };
  }

  if (principal.role === 'PATIENT') {
    if (m.patient_user_id !== principal.userId && m.requester_user_id !== principal.userId) {
      throw new AppError({
        statusCode: 403,
        code: 'FORBIDDEN_MISSION_VITALS',
        message: 'You are not authorized to view vitals for this mission.',
      });
    }
    return {
      missionId: m.id,
      missionCode: m.mission_code,
      patientProfileId: m.patient_profile_id,
      patientRefCode: m.patient_ref_code,
      patientDisplayName: m.patient_display_name ?? 'Patient',
    };
  }

  const orgIds = extractOrgIds(principal);
  const linkRes = await db.query<{ id: string }>(
    `SELECT cm.id
     FROM care_missions cm
     LEFT JOIN mission_participants mp ON mp.care_mission_id = cm.id
     LEFT JOIN referral_requests rr ON rr.care_mission_id = cm.id
     LEFT JOIN hospitals rh ON rh.id = rr.receiving_hospital_id
     WHERE cm.id = $1
       AND cm.tenant_id = $2
       AND (
         mp.user_id = $3
         OR (cardinality($4::uuid[]) > 0 AND (
           mp.organization_id = ANY($4::uuid[])
           OR rr.sending_organization_id = ANY($4::uuid[])
           OR rh.organization_id = ANY($4::uuid[])
         ))
       )
     LIMIT 1`,
    [missionId, principal.tenantId, principal.userId, orgIds]
  );

  if (!linkRes.rows[0]) {
    throw new AppError({
      statusCode: 403,
      code: 'FORBIDDEN_MISSION_VITALS',
      message: 'You are not assigned to this Care Mission or referral.',
    });
  }

  return {
    missionId: m.id,
    missionCode: m.mission_code,
    patientProfileId: m.patient_profile_id,
    patientRefCode: m.patient_ref_code,
    patientDisplayName: m.patient_display_name ?? 'Patient',
  };
}

function buildMetricCard(
  key: CoreMetricKey,
  rowsDesc: VitalObservationRow[],
  getValue: (r: VitalObservationRow) => number | null,
  getSecondary: ((r: VitalObservationRow) => number | null) | null,
  thresholds: Map<string, { lower_threshold: number | null; upper_threshold: number | null }>,
  nowMs: number
): MetricSummaryCard {
  const policy = METRIC_POLICIES[key];
  const validRows = rowsDesc.filter((r) => getValue(r) !== null);
  const latest = validRows[0] ?? null;
  const previous = validRows[1] ?? null;

  const value = latest ? getValue(latest) : null;
  const secondaryValue = latest && getSecondary ? getSecondary(latest) : null;
  const previousValue = previous ? getValue(previous) : null;
  const previousSecondaryValue = previous && getSecondary ? getSecondary(previous) : null;
  const delta =
    value !== null && previousValue !== null
      ? Number((value - previousValue).toFixed(1))
      : null;

  const sparkline = [...rowsDesc]
    .slice(0, 24)
    .reverse()
    .map((r) => ({
      recordedAt: toIso(r.recorded_at) ?? '',
      value: getValue(r),
      ...(getSecondary ? { secondaryValue: getSecondary(r) } : {}),
    }));

  // Informational threshold check (explicitly non-clinical)
  let thresholdNotice: string | null = null;
  if (value !== null && key !== 'blood_pressure') {
    const t = thresholds.get(key);
    if (t) {
      if (t.lower_threshold !== null && value < t.lower_threshold) {
        thresholdNotice = `Below configured informational threshold (${t.lower_threshold} ${policy.unit}). Not a clinical diagnosis.`;
      } else if (t.upper_threshold !== null && value > t.upper_threshold) {
        thresholdNotice = `Above configured informational threshold (${t.upper_threshold} ${policy.unit}). Not a clinical diagnosis.`;
      }
    }
  } else if (value !== null && key === 'blood_pressure') {
    const ts = thresholds.get('systolic_mmhg');
    if (ts && ts.upper_threshold !== null && value > ts.upper_threshold) {
      thresholdNotice = `Systolic above configured informational threshold (${ts.upper_threshold} mmHg). Not a clinical diagnosis.`;
    }
  }

  return {
    key,
    label: policy.label,
    unit: policy.unit,
    value,
    secondaryValue,
    previousValue,
    previousSecondaryValue,
    delta,
    recordedAt: toIso(latest?.recorded_at),
    receivedAt: toIso(latest?.received_at),
    sourceType: latest ? latest.source_type : 'UNAVAILABLE',
    sourceReference: latest?.source_reference ?? latest?.device_id ?? null,
    freshness: computeFreshness(latest?.recorded_at, policy, nowMs),
    qualityStatus: latest?.quality_status ?? 'UNAVAILABLE',
    isSimulated: latest ? Boolean(latest.is_simulated || latest.source_type === 'SIMULATED_DEMO') : false,
    sparkline,
    thresholdNotice,
  };
}

function worstFreshness(states: VitalFreshnessState[]): VitalFreshnessState {
  if (states.every((s) => s === 'UNAVAILABLE')) return 'UNAVAILABLE';
  if (states.includes('CURRENT')) {
    return states.some((s) => s === 'STALE') ? 'DELAYED' : 'CURRENT';
  }
  if (states.includes('DELAYED')) return 'DELAYED';
  return 'STALE';
}

/**
 * Central read model: retrieves latest 5 primary vital cards + sparklines + provenance.
 */
export async function getLatestPatientVitals(
  db: DatabaseClient,
  tenantId: string,
  patientProfileId: string,
  meta: {
    patientRefCode?: string | null;
    patientDisplayName?: string;
    careMissionId?: string | null;
  } = {}
): Promise<PatientVitalsLatestPayload> {
  const [obsRes, sourceRes, thresholdRes, missionRes] = await Promise.all([
    db.query<VitalObservationRow>(
      `SELECT id::text, tenant_id, patient_profile_id, care_mission_id, device_id, scenario_code,
              tick_number, heart_rate_bpm, spo2_pct, systolic_mmhg, diastolic_mmhg,
              respiratory_rate, temperature_c, blood_glucose_mgdl, quality_status,
              alert_flag, alert_summary, is_simulated, source_type, source_reference,
              entered_by_user_id, recorded_at, received_at
       FROM patient_vitals_observations
       WHERE tenant_id = $1 AND patient_profile_id = $2
       ORDER BY recorded_at DESC, id DESC
       LIMIT 36`,
      [tenantId, patientProfileId]
    ),
    db.query<{
      source_type: VitalSourceType;
      connection_status: string;
      last_sync_at: string | Date | null;
    }>(
      `SELECT source_type, connection_status, last_sync_at
       FROM patient_vital_sources
       WHERE tenant_id = $1 AND patient_profile_id = $2
       ORDER BY last_sync_at DESC NULLS LAST, updated_at DESC
       LIMIT 1`,
      [tenantId, patientProfileId]
    ),
    db.query<{
      metric_type: string;
      lower_threshold: number | null;
      upper_threshold: number | null;
    }>(
      `SELECT metric_type, lower_threshold, upper_threshold
       FROM patient_vital_thresholds
       WHERE tenant_id = $1 AND patient_profile_id = $2`,
      [tenantId, patientProfileId]
    ),
    meta.careMissionId
      ? db.query<{ mission_code: string }>(
          `SELECT mission_code FROM care_missions WHERE id = $1 LIMIT 1`,
          [meta.careMissionId]
        )
      : Promise.resolve({ rows: [] as { mission_code: string }[] }),
  ]);

  const rows = obsRes.rows;
  const thresholds = new Map(thresholdRes.rows.map((r) => [r.metric_type, r]));
  const nowMs = Date.now();

  const heartRate = buildMetricCard('heart_rate_bpm', rows, (r) => r.heart_rate_bpm, null, thresholds, nowMs);
  const spo2 = buildMetricCard('spo2_pct', rows, (r) => r.spo2_pct, null, thresholds, nowMs);
  const bloodPressure = buildMetricCard(
    'blood_pressure',
    rows,
    (r) => r.systolic_mmhg,
    (r) => r.diastolic_mmhg,
    thresholds,
    nowMs
  );
  const temperature = buildMetricCard('temperature_c', rows, (r) => r.temperature_c, null, thresholds, nowMs);
  const respiratoryRate = buildMetricCard(
    'respiratory_rate',
    rows,
    (r) => r.respiratory_rate,
    null,
    thresholds,
    nowMs
  );

  const latestRow = rows[0] ?? null;
  const srcRow = sourceRes.rows[0] ?? null;
  const overallFreshness = worstFreshness([
    heartRate.freshness,
    spo2.freshness,
    bloodPressure.freshness,
    temperature.freshness,
    respiratoryRate.freshness,
  ]);
  const isSimulatedDemo = latestRow
    ? Boolean(latestRow.is_simulated || latestRow.source_type === 'SIMULATED_DEMO')
    : false;

  return {
    patientProfileId,
    patientRefCode: meta.patientRefCode ?? null,
    patientDisplayName: meta.patientDisplayName ?? 'Patient',
    careMissionId: meta.careMissionId ?? latestRow?.care_mission_id ?? null,
    careMissionCode: missionRes.rows[0]?.mission_code ?? null,
    hasReadings: rows.length > 0,
    overallFreshness,
    lastRecordedAt: toIso(latestRow?.recorded_at),
    lastSyncAt: toIso(srcRow?.last_sync_at ?? latestRow?.received_at),
    sourceType: latestRow ? latestRow.source_type : 'UNAVAILABLE',
    connectionStatus: srcRow?.connection_status ?? (rows.length > 0 ? 'DISCONNECTED' : 'UNAVAILABLE'),
    isSimulatedDemo,
    disclaimer: isSimulatedDemo
      ? 'SIMULATED DEMO DATA — Synthetic prototype readings for demonstration only. Not real clinical monitoring or diagnostic advice.'
      : 'Prototype coordination display — not a clinically validated medical device.',
    simulator: getVitalsSimulatorStatus(),
    metrics: {
      heartRate,
      spo2,
      bloodPressure,
      temperature,
      respiratoryRate,
    },
    bloodGlucoseMgdl: latestRow?.blood_glucose_mgdl ?? null,
  };
}

/**
 * Retrieves chronological patient health reading history filtered by time range & source.
 */
export async function getPatientVitalsHistory(
  db: DatabaseClient,
  tenantId: string,
  patientProfileId: string,
  options: {
    range?: VitalRangeKey;
    sourceType?: string;
    careMissionId?: string | null;
    limit?: number;
  } = {}
): Promise<{
  patientProfileId: string;
  range: VitalRangeKey;
  sourceFilter: string;
  total: number;
  observations: Array<{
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
  }>;
}> {
  const range: VitalRangeKey = options.range && RANGE_HOURS[options.range] ? options.range : '24h';
  const hours = RANGE_HOURS[range];
  const limit = Math.min(Math.max(options.limit ?? 120, 1), 300);
  const sinceIso = new Date(Date.now() - hours * 3_600_000).toISOString();

  const conditions: string[] = [
    'tenant_id = $1',
    'patient_profile_id = $2',
    'recorded_at >= $3',
  ];
  const params: unknown[] = [tenantId, patientProfileId, sinceIso];

  if (options.sourceType && options.sourceType !== 'ALL') {
    params.push(options.sourceType);
    conditions.push(`source_type = $${params.length}`);
  }
  if (options.careMissionId) {
    params.push(options.careMissionId);
    conditions.push(`care_mission_id = $${params.length}`);
  }
  params.push(limit);

  const res = await db.query<VitalObservationRow>(
    `SELECT id::text, tenant_id, patient_profile_id, care_mission_id, device_id, scenario_code,
            tick_number, heart_rate_bpm, spo2_pct, systolic_mmhg, diastolic_mmhg,
            respiratory_rate, temperature_c, blood_glucose_mgdl, quality_status,
            alert_flag, alert_summary, is_simulated, source_type, source_reference,
            entered_by_user_id, recorded_at, received_at
     FROM patient_vitals_observations
     WHERE ${conditions.join(' AND ')}
     ORDER BY recorded_at ASC, id ASC
     LIMIT $${params.length}`,
    params
  );

  const nowMs = Date.now();
  return {
    patientProfileId,
    range,
    sourceFilter: options.sourceType ?? 'ALL',
    total: res.rows.length,
    observations: res.rows.map((r) => ({
      id: r.id,
      careMissionId: r.care_mission_id,
      heartRateBpm: r.heart_rate_bpm,
      spo2Pct: r.spo2_pct,
      systolicMmhg: r.systolic_mmhg,
      diastolicMmhg: r.diastolic_mmhg,
      respiratoryRate: r.respiratory_rate,
      temperatureC: r.temperature_c,
      bloodGlucoseMgdl: r.blood_glucose_mgdl,
      qualityStatus: r.quality_status,
      sourceType: r.source_type,
      sourceReference: r.source_reference ?? r.device_id,
      isSimulated: Boolean(r.is_simulated || r.source_type === 'SIMULATED_DEMO'),
      alertFlag: r.alert_flag,
      alertSummary: r.alert_summary,
      recordedAt: toIso(r.recorded_at) ?? '',
      receivedAt: toIso(r.received_at) ?? '',
      freshness: computeFreshness(r.recorded_at, METRIC_POLICIES.heart_rate_bpm, nowMs),
    })),
  };
}

/**
 * Append-only central write path for any new vital observation (manual or simulator).
 * Updates source registry and publishes an authorized `patient.vitals.updated` event transactionally.
 */
export async function recordPatientVitalObservation(
  db: DatabaseClient,
  input: {
    tenantId: string;
    patientProfileId: string;
    careMissionId?: string | null;
    deviceId: string;
    sourceType: VitalSourceType;
    sourceName: string;
    sourceReference?: string | null;
    scenarioCode?: string;
    tickNumber?: number;
    heartRateBpm?: number | null;
    spo2Pct?: number | null;
    systolicMmhg?: number | null;
    diastolicMmhg?: number | null;
    respiratoryRate?: number | null;
    temperatureC?: number | null;
    bloodGlucoseMgdl?: number | null;
    qualityStatus?: string;
    enteredByUserId?: string | null;
    recordedAt?: Date;
  }
): Promise<VitalObservationRow> {
  const isSimulated = input.sourceType === 'SIMULATED_DEMO';
  const recordedAtIso = (input.recordedAt ?? new Date()).toISOString();

  // Simple technical safety check: require at least one non-null reading.
  const hasAny =
    input.heartRateBpm != null ||
    input.spo2Pct != null ||
    input.systolicMmhg != null ||
    input.diastolicMmhg != null ||
    input.respiratoryRate != null ||
    input.temperatureC != null ||
    input.bloodGlucoseMgdl != null;
  if (!hasAny) {
    throw new AppError({
      statusCode: 400,
      code: 'EMPTY_MEASUREMENT',
      message: 'At least one valid vital measurement value must be provided.',
    });
  }

  return db.withTransaction(async (tx) => {
    const inserted = await tx.query<VitalObservationRow>(
      `INSERT INTO patient_vitals_observations (
         tenant_id, patient_profile_id, care_mission_id, device_id, scenario_code,
         tick_number, heart_rate_bpm, spo2_pct, systolic_mmhg, diastolic_mmhg,
         respiratory_rate, temperature_c, blood_glucose_mgdl, quality_status,
         alert_flag, alert_summary, is_simulated, source_type, source_reference,
         entered_by_user_id, recorded_at, received_at
       ) VALUES (
         $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,FALSE,NULL,$15,$16,$17,$18,$19,CURRENT_TIMESTAMP
       )
       RETURNING id::text, tenant_id, patient_profile_id, care_mission_id, device_id, scenario_code,
                 tick_number, heart_rate_bpm, spo2_pct, systolic_mmhg, diastolic_mmhg,
                 respiratory_rate, temperature_c, blood_glucose_mgdl, quality_status,
                 alert_flag, alert_summary, is_simulated, source_type, source_reference,
                 entered_by_user_id, recorded_at, received_at`,
      [
        input.tenantId,
        input.patientProfileId,
        input.careMissionId ?? null,
        input.deviceId,
        input.scenarioCode ?? (isSimulated ? 'stable' : 'manual_entry'),
        input.tickNumber ?? 0,
        input.heartRateBpm ?? null,
        input.spo2Pct ?? null,
        input.systolicMmhg ?? null,
        input.diastolicMmhg ?? null,
        input.respiratoryRate ?? null,
        input.temperatureC ?? null,
        input.bloodGlucoseMgdl ?? null,
        input.qualityStatus ?? 'VALID',
        isSimulated,
        input.sourceType,
        input.sourceReference ?? input.deviceId,
        input.enteredByUserId ?? null,
        recordedAtIso,
      ]
    );
    const row = inserted.rows[0]!;

    const connStatus = isSimulated
      ? getVitalsSimulatorStatus().enabled
        ? 'SIMULATOR_ACTIVE'
        : 'SIMULATOR_PAUSED'
      : input.sourceType === 'MANUAL_ENTRY'
        ? 'MANUAL_ONLY'
        : 'CONNECTED';

    await tx.query(
      `INSERT INTO patient_vital_sources (
         tenant_id, patient_profile_id, source_type, source_name, device_identifier,
         connection_status, last_sync_at, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)
       ON CONFLICT (patient_profile_id, source_type, source_name)
       DO UPDATE SET
         connection_status = EXCLUDED.connection_status,
         device_identifier = EXCLUDED.device_identifier,
         last_sync_at = CURRENT_TIMESTAMP,
         updated_at = CURRENT_TIMESTAMP`,
      [
        input.tenantId,
        input.patientProfileId,
        input.sourceType,
        input.sourceName,
        input.deviceId,
        connStatus,
      ]
    );

    // Emit authorized event WITHOUT sensitive raw medical payload or PII.
    await enqueueDomainEvent(tx, {
      tenantId: input.tenantId,
      eventType: 'patient.vitals.updated',
      channelScope: input.careMissionId ? 'MISSION' : 'TENANT',
      visibilityScope: 'PATIENT_VISIBLE',
      careMissionId: input.careMissionId ?? null,
      payload: {
        observationId: row.id,
        patientProfileId: input.patientProfileId,
        careMissionId: input.careMissionId ?? null,
        sourceType: input.sourceType,
        qualityStatus: row.quality_status,
        recordedAt: toIso(row.recorded_at),
      },
      isSimulated,
    });

    return row;
  });
}

/**
 * Dispatcher-safe minimized coordination summary (does not expose full raw history).
 */
export async function getDispatcherVitalsCoordination(
  db: DatabaseClient,
  tenantId: string,
  mission: { missionId: string; missionCode: string; patientProfileId: string | null }
): Promise<DispatcherVitalsCoordinationPayload> {
  if (!mission.patientProfileId) {
    return {
      careMissionId: mission.missionId,
      careMissionCode: mission.missionCode,
      patientProfileId: null,
      minimizedForRole: 'DISPATCHER',
      hasReadings: false,
      overallFreshness: 'UNAVAILABLE',
      lastRecordedAt: null,
      sourceType: 'UNAVAILABLE',
      isSimulatedDemo: false,
      alertFlag: false,
      alertSummary: null,
      note: 'No linked patient profile on this mission.',
    };
  }

  const res = await db.query<{
    recorded_at: string | Date;
    source_type: VitalSourceType;
    is_simulated: boolean;
    alert_flag: boolean;
    alert_summary: string | null;
  }>(
    `SELECT recorded_at, source_type, is_simulated, alert_flag, alert_summary
     FROM patient_vitals_observations
     WHERE tenant_id = $1 AND patient_profile_id = $2
     ORDER BY recorded_at DESC, id DESC
     LIMIT 1`,
    [tenantId, mission.patientProfileId]
  );
  const latest = res.rows[0];
  if (!latest) {
    return {
      careMissionId: mission.missionId,
      careMissionCode: mission.missionCode,
      patientProfileId: mission.patientProfileId,
      minimizedForRole: 'DISPATCHER',
      hasReadings: false,
      overallFreshness: 'UNAVAILABLE',
      lastRecordedAt: null,
      sourceType: 'UNAVAILABLE',
      isSimulatedDemo: false,
      alertFlag: false,
      alertSummary: null,
      note: 'No vitals recorded yet for this patient. Dispatch coordination summary only.',
    };
  }

  return {
    careMissionId: mission.missionId,
    careMissionCode: mission.missionCode,
    patientProfileId: mission.patientProfileId,
    minimizedForRole: 'DISPATCHER',
    hasReadings: true,
    overallFreshness: computeFreshness(latest.recorded_at, METRIC_POLICIES.heart_rate_bpm),
    lastRecordedAt: toIso(latest.recorded_at),
    sourceType: latest.source_type,
    isSimulatedDemo: Boolean(latest.is_simulated || latest.source_type === 'SIMULATED_DEMO'),
    alertFlag: latest.alert_flag,
    alertSummary: latest.alert_summary,
    note: 'Minimized coordination view — full medical readings are restricted to care-team roles.',
  };
}

/**
 * Admin-only source/simulator oversight (zero raw patient health values or PII).
 */
export async function getVitalsOversightSummary(
  db: DatabaseClient,
  tenantId: string
): Promise<{
  simulator: SimulatorStatusInfo;
  totalObservations: number;
  bySourceType: Array<{ sourceType: string; count: number }>;
  registeredSources: Array<{
    sourceType: string;
    sourceName: string;
    connectionStatus: string;
    lastSyncAt: string | null;
    count: number;
  }>;
  latestObservationAt: string | null;
}> {
  const [totalRes, byTypeRes, sourcesRes] = await Promise.all([
    db.query<{ cnt: number; latest: string | Date | null }>(
      `SELECT COUNT(*)::int AS cnt, MAX(recorded_at) AS latest
       FROM patient_vitals_observations WHERE tenant_id = $1`,
      [tenantId]
    ),
    db.query<{ source_type: string; cnt: number }>(
      `SELECT source_type, COUNT(*)::int AS cnt
       FROM patient_vitals_observations
       WHERE tenant_id = $1
       GROUP BY source_type
       ORDER BY cnt DESC`,
      [tenantId]
    ),
    db.query<{
      source_type: string;
      source_name: string;
      connection_status: string;
      last_sync_at: string | Date | null;
      cnt: number;
    }>(
      `SELECT source_type, source_name, connection_status,
              MAX(last_sync_at) AS last_sync_at, COUNT(*)::int AS cnt
       FROM patient_vital_sources
       WHERE tenant_id = $1
       GROUP BY source_type, source_name, connection_status
       ORDER BY source_type, source_name`,
      [tenantId]
    ),
  ]);

  return {
    simulator: getVitalsSimulatorStatus(),
    totalObservations: totalRes.rows[0]?.cnt ?? 0,
    latestObservationAt: toIso(totalRes.rows[0]?.latest),
    bySourceType: byTypeRes.rows.map((r) => ({ sourceType: r.source_type, count: r.cnt })),
    registeredSources: sourcesRes.rows.map((r) => ({
      sourceType: r.source_type,
      sourceName: r.source_name,
      connectionStatus: r.connection_status,
      lastSyncAt: toIso(r.last_sync_at),
      count: r.cnt,
    })),
  };
}

/**
 * Idempotent 24-hour deterministic SIMULATED_DEMO vitals seed for a single synthetic demo
 * patient inside an `is_demo = TRUE` tenant. Never modifies non-demo users or duplicates readings.
 */
async function seedSingleDemoPatientVitals24h(
  db: DatabaseClient,
  spec: {
    email: string;
    deviceId: string;
    sourceName: string;
    seed: number;
    preferredMissionCodes: ReadonlyArray<string>;
    scenarioCode?: string;
  }
): Promise<{ seeded: boolean; count: number; patientProfileId: string | null; careMissionId: string | null }> {
  const target = await db.query<{
    tenant_id: string;
    patient_profile_id: string;
  }>(
    `SELECT pp.tenant_id, pp.id AS patient_profile_id
     FROM users u
     JOIN tenants t ON t.id = u.tenant_id AND t.is_demo = TRUE
     JOIN patient_profiles pp ON pp.user_id = u.id
     WHERE lower(u.email) = lower($1)
       AND u.is_demo = TRUE
       AND lower(u.email) LIKE '%@demo.lifeline.test'
     LIMIT 1`,
    [spec.email]
  );
  const t = target.rows[0];
  if (!t) return { seeded: false, count: 0, patientProfileId: null, careMissionId: null };

  const missionRes = await db.query<{ id: string }>(
    `SELECT id FROM care_missions
     WHERE tenant_id = $1 AND patient_profile_id = $2
     ORDER BY (CASE
       WHEN mission_code = $3 THEN 0
       WHEN mission_code = $4 THEN 1
       WHEN mission_code = $5 THEN 2
       ELSE 3
     END), created_at DESC
     LIMIT 1`,
    [
      t.tenant_id,
      t.patient_profile_id,
      spec.preferredMissionCodes[0] ?? '',
      spec.preferredMissionCodes[1] ?? '',
      spec.preferredMissionCodes[2] ?? '',
    ]
  );
  const careMissionId = missionRes.rows[0]?.id ?? null;

  // Idempotency guard: if readings already exist for this device_id, never duplicate or overwrite.
  const existing = await db.query<{ cnt: number }>(
    `SELECT COUNT(*)::int AS cnt
     FROM patient_vitals_observations
     WHERE tenant_id = $1 AND patient_profile_id = $2 AND device_id = $3`,
    [t.tenant_id, t.patient_profile_id, spec.deviceId]
  );
  if ((existing.rows[0]?.cnt ?? 0) > 0) {
    return {
      seeded: false,
      count: existing.rows[0]?.cnt ?? 0,
      patientProfileId: t.patient_profile_id,
      careMissionId,
    };
  }

  const totalPoints = 25; // One reading every hour across last 24h (ends at "now")
  const nowMs = Date.now();
  const scenarioCode = spec.scenarioCode ?? 'stable';
  await db.withTransaction(async (tx) => {
    for (let i = 0; i < totalPoints; i++) {
      const hoursAgo = totalPoints - 1 - i;
      const recordedAt = new Date(nowMs - hoursAgo * 3_600_000).toISOString();
      const sample = generateVitalSample({
        scenarioCode,
        seed: spec.seed,
        tickNumber: i + 1,
        maxTicks: totalPoints,
        deviceId: spec.deviceId,
      });
      await tx.query(
        `INSERT INTO patient_vitals_observations (
           tenant_id, patient_profile_id, care_mission_id, device_id, scenario_code,
           tick_number, heart_rate_bpm, spo2_pct, systolic_mmhg, diastolic_mmhg,
           respiratory_rate, temperature_c, blood_glucose_mgdl, quality_status,
           alert_flag, alert_summary, is_simulated, source_type, source_reference,
           recorded_at, received_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'VALID',FALSE,NULL,TRUE,'SIMULATED_DEMO',$14,$15,$15)`,
        [
          t.tenant_id,
          t.patient_profile_id,
          careMissionId,
          spec.deviceId,
          scenarioCode,
          i + 1,
          sample.heartRateBpm,
          sample.spo2Pct,
          sample.systolicMmhg,
          sample.diastolicMmhg,
          sample.respiratoryRate,
          sample.temperatureC,
          sample.bloodGlucoseMgdl,
          spec.deviceId,
          recordedAt,
        ]
      );
    }

    await tx.query(
      `INSERT INTO patient_vital_sources (
         tenant_id, patient_profile_id, source_type, source_name, device_identifier,
         connection_status, last_sync_at, updated_at
       ) VALUES ($1,$2,'SIMULATED_DEMO',$3,$4,$5,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)
       ON CONFLICT (patient_profile_id, source_type, source_name)
       DO UPDATE SET last_sync_at = CURRENT_TIMESTAMP, connection_status = EXCLUDED.connection_status, updated_at = CURRENT_TIMESTAMP`,
      [
        t.tenant_id,
        t.patient_profile_id,
        spec.sourceName,
        spec.deviceId,
        getVitalsSimulatorStatus().enabled ? 'SIMULATOR_ACTIVE' : 'SIMULATOR_PAUSED',
      ]
    );
  });

  return {
    seeded: true,
    count: totalPoints,
    patientProfileId: t.patient_profile_id,
    careMissionId,
  };
}

/**
 * Idempotent 24-hour deterministic SIMULATED_DEMO vitals seed for the flagship
 * demo patient (`patient.kiran@demo.lifeline.test`), linked to `CM-TRI-2026-0105`
 * (or `MSN-DEMO-002` / `MSN-DEMO-001` in core/demo-capacity profiles so clinician
 * referrals display matching synthetic vitals).
 */
export async function seedDemoPatientVitals24h(
  db: DatabaseClient
): Promise<{ seeded: boolean; count: number; patientProfileId: string | null; careMissionId: string | null }> {
  return seedSingleDemoPatientVitals24h(db, {
    email: DEMO_KIRAN_EMAIL,
    deviceId: DEMO_VITALS_DEVICE_ID,
    sourceName: DEMO_VITALS_SOURCE_NAME,
    seed: 20261228,
    preferredMissionCodes: [DEMO_KIRAN_MISSION_CODE, 'MSN-DEMO-002', 'MSN-DEMO-001'],
  });
}

/**
 * Seeds deterministic, idempotent 24-hour SIMULATED_DEMO vitals for all synthetic
 * core demo patients (`kiran` and `meera`). Strictly demo-tenant scoped; safe to call
 * on both fresh databases and partially initialized demo databases without altering
 * existing records, user passwords, or non-demo data.
 */
export async function seedAllDemoPatientVitals(db: DatabaseClient): Promise<{
  results: Array<{
    email: string;
    seeded: boolean;
    count: number;
    patientProfileId: string | null;
    careMissionId: string | null;
  }>;
}> {
  const kiran = await seedDemoPatientVitals24h(db);
  const meera = await seedSingleDemoPatientVitals24h(db, {
    email: 'patient.meera@demo.lifeline.test',
    deviceId: 'SIM-DEMO-MEERA-24H',
    sourceName: DEMO_VITALS_SOURCE_NAME,
    seed: 20261229,
    preferredMissionCodes: ['MSN-DEMO-003', 'MSN-DEMO-004'],
  });
  return {
    results: [
      { email: DEMO_KIRAN_EMAIL, ...kiran },
      { email: 'patient.meera@demo.lifeline.test', ...meera },
    ],
  };
}
