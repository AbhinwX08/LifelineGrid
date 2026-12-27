import type { DatabaseClient } from '../../config/database.js';
import { AppError } from '../../common/errors/app-error.js';
import { getDatabaseClient } from '../../config/database.js';
import { logger } from '../../config/logger.js';
import { getRoutingProvider, type RouteGeometryResult } from '../allocation/routing-provider.js';
import { enqueueDomainEvent } from '../events/domain-outbox.service.js';
import { generateVitalSample, VITAL_SCENARIOS } from './vitals-engine.js';

export type SimulationSpeedMode = 'RAPID' | 'NORMAL' | 'SLOW' | 'PAUSED' | 'STEP';

export const SPEED_INTERVAL_MS: Record<SimulationSpeedMode, number> = {
  RAPID: 750,
  NORMAL: 2000,
  SLOW: 5000,
  PAUSED: 2000,
  STEP: 2000,
};

export interface SimulationRunRow {
  id: string;
  tenant_id: string;
  scenario_code: string;
  scenario_name: string;
  seed: number;
  status: 'IDLE' | 'RUNNING' | 'PAUSED' | 'COMPLETED' | 'STOPPED' | 'FAILED';
  speed_mode: SimulationSpeedMode;
  tick_interval_ms: number;
  current_tick: number;
  max_ticks: number;
  patient_profile_id: string | null;
  care_mission_id: string | null;
  ambulance_id: string | null;
  hospital_id: string | null;
  route_geojson: RouteGeometryResult | null;
  route_distance_meters: number | null;
  route_duration_seconds: number | null;
  route_source: 'VERIFIED_ROUTING_PROVIDER' | 'SIMULATED_HAVERSINE_FALLBACK' | null;
  started_at: string | Date | null;
  paused_at: string | Date | null;
  completed_at: string | Date | null;
  updated_at: string | Date;
}

const activeTimers = new Map<string, ReturnType<typeof setInterval>>();

function interpolateRoutePoint(
  geojson: RouteGeometryResult | null,
  fraction: number
): { lat: number; lng: number; headingDeg: number } | null {
  if (!geojson || geojson.coordinates.length < 2) return null;
  const coords = geojson.coordinates;
  const clamped = Math.max(0, Math.min(1, fraction));
  const pos = clamped * (coords.length - 1);
  const idx = Math.min(coords.length - 2, Math.floor(pos));
  const localT = pos - idx;
  const [lng0, lat0] = coords[idx]!;
  const [lng1, lat1] = coords[idx + 1]!;
  const lng = lng0 + (lng1 - lng0) * localT;
  const lat = lat0 + (lat1 - lat0) * localT;
  const headingRad = Math.atan2(lng1 - lng0, lat1 - lat0);
  const headingDeg = ((headingRad * 180) / Math.PI + 360) % 360;
  return {
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
    headingDeg: Math.round(headingDeg),
  };
}

export async function createSimulationRun(
  db: DatabaseClient,
  input: {
    tenantId: string;
    scenarioCode: string;
    seed?: number;
    speedMode?: SimulationSpeedMode;
    maxTicks?: number;
    patientProfileId?: string | null;
    careMissionId?: string | null;
    ambulanceId?: string | null;
    hospitalId?: string | null;
    createdByUserId?: string | null;
  }
): Promise<SimulationRunRow> {
  if (process.env['NODE_ENV'] === 'production') {
    throw new AppError({
      statusCode: 403,
      code: 'SIMULATION_DISABLED_IN_PRODUCTION',
      message: 'SAFETY BLOCK: Synthetic scenario simulation is disabled in production.',
    });
  }

  const spec = VITAL_SCENARIOS.find((s) => s.code === input.scenarioCode) ?? VITAL_SCENARIOS[0]!;
  const seed = input.seed ?? 20261227;
  const speedMode: SimulationSpeedMode = input.speedMode ?? 'NORMAL';
  const tickIntervalMs = SPEED_INTERVAL_MS[speedMode];
  const maxTicks = input.maxTicks ?? spec.defaultTicks;

  // Auto-resolve flagship synthetic entities if not explicitly passed
  let patientProfileId = input.patientProfileId ?? null;
  let careMissionId = input.careMissionId ?? null;
  let ambulanceId = input.ambulanceId ?? null;
  let hospitalId = input.hospitalId ?? null;

  if (!patientProfileId) {
    const p = await db.query<{ id: string }>(
      `SELECT id FROM patient_profiles WHERE tenant_id = $1 ORDER BY created_at ASC LIMIT 1`,
      [input.tenantId]
    );
    patientProfileId = p.rows[0]?.id ?? null;
  }
  if (!careMissionId) {
    const m = await db.query<{ id: string }>(
      `SELECT id FROM care_missions WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [input.tenantId]
    );
    careMissionId = m.rows[0]?.id ?? null;
  }
  if (!ambulanceId) {
    const a = await db.query<{ id: string }>(
      `SELECT id FROM ambulances WHERE tenant_id = $1 AND current_latitude IS NOT NULL ORDER BY vehicle_code ASC LIMIT 1`,
      [input.tenantId]
    );
    ambulanceId = a.rows[0]?.id ?? null;
  }
  if (!hospitalId) {
    const h = await db.query<{ id: string }>(
      `SELECT id FROM hospitals WHERE tenant_id = $1 AND latitude IS NOT NULL ORDER BY facility_code ASC LIMIT 1`,
      [input.tenantId]
    );
    hospitalId = h.rows[0]?.id ?? null;
  }

  // Pre-compute route geometry (OSRM if configured, explicit Haversine fallback otherwise)
  let routeGeoJson: RouteGeometryResult | null = null;
  let routeDistanceMeters: number | null = null;
  let routeDurationSeconds: number | null = null;
  let routeSource: 'VERIFIED_ROUTING_PROVIDER' | 'SIMULATED_HAVERSINE_FALLBACK' | null = null;

  if (ambulanceId && hospitalId) {
    const [ambCoords, hospCoords] = await Promise.all([
      db.query<{ current_latitude: number | null; current_longitude: number | null }>(
        `SELECT current_latitude, current_longitude FROM ambulances WHERE id = $1`,
        [ambulanceId]
      ),
      db.query<{ latitude: number | null; longitude: number | null }>(
        `SELECT latitude, longitude FROM hospitals WHERE id = $1`,
        [hospitalId]
      ),
    ]);
    const a = ambCoords.rows[0];
    const h = hospCoords.rows[0];
    if (a?.current_latitude != null && h?.latitude != null) {
      const route = await getRoutingProvider().calculate({
        originLat: a.current_latitude,
        originLng: a.current_longitude,
        destLat: h.latitude,
        destLng: h.longitude,
      });
      routeGeoJson = route.geometry;
      routeDistanceMeters = route.distanceMeters;
      routeDurationSeconds = route.durationSeconds;
      routeSource =
        route.etaSource === 'VERIFIED_ROUTING_PROVIDER'
          ? 'VERIFIED_ROUTING_PROVIDER'
          : 'SIMULATED_HAVERSINE_FALLBACK';
    }
  }

  const run = await db.withTransaction(async (tx) => {
    const res = await tx.query<SimulationRunRow>(
      `INSERT INTO simulation_runs (
         tenant_id, scenario_code, scenario_name, seed, status, speed_mode,
         tick_interval_ms, current_tick, max_ticks, patient_profile_id,
         care_mission_id, ambulance_id, hospital_id, route_geojson,
         route_distance_meters, route_duration_seconds, route_source,
         created_by_user_id, started_at, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,0,$8,$9,$10,$11,$12,$13::jsonb,$14,$15,$16,$17,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)
       RETURNING *`,
      [
        input.tenantId,
        spec.code,
        spec.name,
        seed,
        speedMode === 'PAUSED' ? 'PAUSED' : speedMode === 'STEP' ? 'PAUSED' : 'RUNNING',
        speedMode,
        tickIntervalMs,
        maxTicks,
        patientProfileId,
        careMissionId,
        ambulanceId,
        hospitalId,
        routeGeoJson ? JSON.stringify(routeGeoJson) : null,
        routeDistanceMeters,
        routeDurationSeconds,
        routeSource,
        input.createdByUserId ?? null,
      ]
    );
    const created = res.rows[0]!;
    await enqueueDomainEvent(tx, {
      tenantId: input.tenantId,
      eventType: 'simulation.started',
      channelScope: 'TENANT',
      visibilityScope: 'PUBLIC_STATUS',
      careMissionId,
      payload: {
        runId: created.id,
        scenarioCode: spec.code,
        scenarioName: spec.name,
        speedMode,
        maxTicks,
        routeSource,
      },
      isSimulated: true,
    });
    return created;
  });

  if (run.status === 'RUNNING') {
    startRunTimer(run.id, run.tick_interval_ms);
  }
  return run;
}

export async function stepSimulationRun(
  db: DatabaseClient,
  runId: string,
  tenantId: string
): Promise<{ run: SimulationRunRow; vital: ReturnType<typeof generateVitalSample>; position: { lat: number; lng: number; headingDeg: number } | null } | null> {
  const result = await db.withTransaction(async (tx) => {
    const res = await tx.query<SimulationRunRow>(
      `SELECT * FROM simulation_runs WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [runId, tenantId]
    );
    const run = res.rows[0];
    if (!run || run.status === 'COMPLETED' || run.status === 'STOPPED') {
      return null;
    }

    const nextTick = run.current_tick + 1;
    const isComplete = nextTick >= run.max_ticks;

    const vital = generateVitalSample({
      scenarioCode: run.scenario_code,
      seed: run.seed,
      tickNumber: nextTick,
      maxTicks: run.max_ticks,
    });

    await tx.query(
      `INSERT INTO patient_vitals_observations (
         tenant_id, patient_profile_id, care_mission_id, simulation_run_id,
         device_id, scenario_code, tick_number, heart_rate_bpm, spo2_pct,
         systolic_mmhg, diastolic_mmhg, respiratory_rate, temperature_c,
         blood_glucose_mgdl, pain_score, consciousness_code, ecg_rhythm,
         ecg_waveform, quality_status, alert_flag, alert_summary, is_simulated, recorded_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18::jsonb,$19,$20,$21,TRUE,CURRENT_TIMESTAMP)`,
      [
        run.tenant_id,
        run.patient_profile_id,
        run.care_mission_id,
        run.id,
        vital.deviceId,
        run.scenario_code,
        nextTick,
        vital.heartRateBpm,
        vital.spo2Pct,
        vital.systolicMmhg,
        vital.diastolicMmhg,
        vital.respiratoryRate,
        vital.temperatureC,
        vital.bloodGlucoseMgdl,
        vital.painScore,
        vital.consciousnessCode,
        vital.ecgRhythm,
        JSON.stringify(vital.ecgWaveform),
        vital.qualityStatus,
        vital.alertFlag,
        vital.alertSummary,
      ]
    );

    const progress = nextTick / run.max_ticks;
    const position = interpolateRoutePoint(run.route_geojson, progress);

    if (position && run.ambulance_id) {
      const remainingSec = run.route_duration_seconds
        ? Math.max(0, Math.round(run.route_duration_seconds * (1 - progress)))
        : null;
      await tx.query(
        `UPDATE ambulances
         SET current_latitude = $1, current_longitude = $2, last_location_at = CURRENT_TIMESTAMP
         WHERE id = $3`,
        [position.lat, position.lng, run.ambulance_id]
      );
      await tx.query(
        `INSERT INTO ambulance_location_history (
           ambulance_id, latitude, longitude, heading_deg, speed_kph, accuracy_meters,
           location_source, is_simulated, recorded_at, received_at
         ) VALUES ($1,$2,$3,$4,$5,9,'SIMULATION',TRUE,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)`,
        [run.ambulance_id, position.lat, position.lng, position.headingDeg, isComplete ? 0 : 42]
      );
      await enqueueDomainEvent(tx, {
        tenantId: run.tenant_id,
        eventType: 'ambulance.location.updated',
        channelScope: run.care_mission_id ? 'MISSION' : 'TENANT',
        visibilityScope: 'CARE_TEAM',
        careMissionId: run.care_mission_id,
        payload: {
          runId: run.id,
          ambulanceId: run.ambulance_id,
          latitude: position.lat,
          longitude: position.lng,
          headingDeg: position.headingDeg,
          etaSeconds: remainingSec,
          progressPct: Math.round(progress * 100),
          locationProvenance: 'SIMULATION',
        },
        isSimulated: true,
      });
    }

    await enqueueDomainEvent(tx, {
      tenantId: run.tenant_id,
      eventType: 'patient.vitals.updated',
      channelScope: run.care_mission_id ? 'MISSION' : 'TENANT',
      visibilityScope: 'PATIENT_VISIBLE',
      careMissionId: run.care_mission_id,
      payload: {
        runId: run.id,
        patientProfileId: run.patient_profile_id,
        scenarioCode: run.scenario_code,
        tickNumber: nextTick,
        maxTicks: run.max_ticks,
        heartRateBpm: vital.heartRateBpm,
        spo2Pct: vital.spo2Pct,
        systolicMmhg: vital.systolicMmhg,
        diastolicMmhg: vital.diastolicMmhg,
        respiratoryRate: vital.respiratoryRate,
        temperatureC: vital.temperatureC,
        ecgRhythm: vital.ecgRhythm,
        qualityStatus: vital.qualityStatus,
        alertFlag: vital.alertFlag,
        alertSummary: vital.alertSummary,
      },
      isSimulated: true,
    });

    if (vital.alertFlag && vital.alertSummary) {
      await enqueueDomainEvent(tx, {
        tenantId: run.tenant_id,
        eventType: 'alert.triggered',
        channelScope: 'TENANT',
        visibilityScope: 'CARE_TEAM',
        careMissionId: run.care_mission_id,
        payload: {
          runId: run.id,
          category: 'SIMULATED_VITAL_THRESHOLD',
          severity: vital.spo2Pct !== null && vital.spo2Pct <= 90 ? 'CRITICAL' : 'HIGH',
          summary: vital.alertSummary,
          tickNumber: nextTick,
        },
        isSimulated: true,
      });
    }

    const updatedRes = await tx.query<SimulationRunRow>(
      `UPDATE simulation_runs
       SET current_tick = $1,
           status = $2,
           completed_at = CASE WHEN $2 = 'COMPLETED' THEN CURRENT_TIMESTAMP ELSE completed_at END,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $3
       RETURNING *`,
      [nextTick, isComplete ? 'COMPLETED' : run.status, run.id]
    );
    const updatedRun = updatedRes.rows[0]!;

    if (isComplete) {
      await enqueueDomainEvent(tx, {
        tenantId: run.tenant_id,
        eventType: 'simulation.completed',
        channelScope: 'TENANT',
        visibilityScope: 'PUBLIC_STATUS',
        careMissionId: run.care_mission_id,
        payload: { runId: run.id, scenarioCode: run.scenario_code, totalTicks: nextTick },
        isSimulated: true,
      });
    }

    return { run: updatedRun, vital, position };
  });

  // Stop timer strictly AFTER transaction commits so a rollback never kills an active timer.
  if (result?.run.status === 'COMPLETED') {
    stopRunTimer(result.run.id);
  }
  return result;
}

export function startRunTimer(runId: string, intervalMs: number): void {
  stopRunTimer(runId);
  const timer = setInterval(async () => {
    const db = await getDatabaseClient();
    if (!db) return;
    try {
      const row = await db.query<{ tenant_id: string; status: string }>(
        `SELECT tenant_id, status FROM simulation_runs WHERE id = $1 LIMIT 1`,
        [runId]
      );
      if (!row.rows[0] || row.rows[0].status !== 'RUNNING') {
        stopRunTimer(runId);
        return;
      }
      await stepSimulationRun(db, runId, row.rows[0].tenant_id);
    } catch (err) {
      logger.warn(
        { runId, err: err instanceof Error ? err.message : 'unknown' },
        'Simulation tick failed; pausing timer'
      );
      stopRunTimer(runId);
    }
  }, Math.max(400, intervalMs));
  timer.unref?.();
  activeTimers.set(runId, timer);
}

export function stopRunTimer(runId: string): void {
  const existing = activeTimers.get(runId);
  if (existing) {
    clearInterval(existing);
    activeTimers.delete(runId);
  }
}

export function stopAllSimulationTimers(): void {
  for (const id of Array.from(activeTimers.keys())) {
    stopRunTimer(id);
  }
}

/**
 * Reconciles any simulation_runs left in status='RUNNING' after a process crash/restart.
 * Transitions orphaned runs cleanly to 'PAUSED' and emits a replayable domain event so no
 * client mistakes a dead background timer for an active simulation.
 */
export async function recoverOrphanedSimulationRuns(
  db: DatabaseClient
): Promise<{ recoveredRunIds: string[] }> {
  const orphaned = await db.query<{ id: string; tenant_id: string; care_mission_id: string | null }>(
    `SELECT id, tenant_id, care_mission_id FROM simulation_runs WHERE status = 'RUNNING'`
  );
  const recoveredRunIds: string[] = [];

  for (const row of orphaned.rows) {
    if (activeTimers.has(row.id)) continue;
    await db.withTransaction(async (tx) => {
      const updated = await tx.query<{ id: string }>(
        `UPDATE simulation_runs
         SET status = 'PAUSED', paused_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
         WHERE id = $1 AND status = 'RUNNING'
         RETURNING id`,
        [row.id]
      );
      if (!updated.rows[0]) return;
      await enqueueDomainEvent(tx, {
        tenantId: row.tenant_id,
        eventType: 'simulation.paused',
        channelScope: 'TENANT',
        visibilityScope: 'PUBLIC_STATUS',
        careMissionId: row.care_mission_id,
        payload: { runId: row.id, reason: 'SERVER_RESTART_RECOVERY' },
        isSimulated: true,
      });
      recoveredRunIds.push(row.id);
    });
  }

  if (recoveredRunIds.length > 0) {
    logger.warn(
      { recoveredCount: recoveredRunIds.length },
      'Recovered orphaned RUNNING simulation runs to PAUSED on startup'
    );
  }
  return { recoveredRunIds };
}
