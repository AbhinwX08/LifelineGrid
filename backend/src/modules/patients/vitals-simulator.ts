import crypto from 'node:crypto';
import { getDatabaseClient } from '../../config/database.js';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { ensureRedisClient } from '../../config/redis.js';
import { generateVitalSample } from '../simulation/vitals-engine.js';
import {
  DEMO_KIRAN_EMAIL,
  DEMO_KIRAN_MISSION_CODE,
  DEMO_VITALS_DEVICE_ID,
  DEMO_VITALS_SOURCE_NAME,
  recordPatientVitalObservation,
  seedDemoPatientVitals24h,
  setVitalsSimulatorActive,
} from './patient-vitals.service.js';

const LOCK_KEY = 'lifeline:vitals-sim:leader';
const instanceId = crypto.randomUUID();

let timer: ReturnType<typeof setInterval> | null = null;
let tickCounter = 100;

async function acquireDistributedTickLock(ttlMs: number): Promise<boolean> {
  try {
    const redis = ensureRedisClient();
    if (!redis || !redis.isReady) return true; // Single-instance fallback when Redis is absent
    const res = await redis.set(LOCK_KEY, instanceId, {
      NX: true,
      PX: Math.max(5_000, ttlMs),
    });
    return res === 'OK';
  } catch {
    // Fail gracefully: continue single-instance tick if Redis drops temporarily
    return true;
  }
}

async function runSingleSimulatorTick(): Promise<void> {
  if (env.NODE_ENV === 'production' || !env.VITALS_SIMULATOR_ENABLED) return;
  const db = await getDatabaseClient();
  if (!db) return;

  const acquired = await acquireDistributedTickLock(env.VITALS_SIMULATOR_INTERVAL_MS - 2_000);
  if (!acquired) return;

  const target = await db.query<{
    tenant_id: string;
    patient_profile_id: string;
  }>(
    `SELECT pp.tenant_id, pp.id AS patient_profile_id
     FROM users u
     JOIN patient_profiles pp ON pp.user_id = u.id
     WHERE u.email = $1
     LIMIT 1`,
    [DEMO_KIRAN_EMAIL]
  );
  const t = target.rows[0];
  if (!t) return;

  const missionRes = await db.query<{ id: string }>(
    `SELECT id FROM care_missions
     WHERE tenant_id = $1 AND patient_profile_id = $2
     ORDER BY (CASE
       WHEN mission_code = $3 THEN 0
       WHEN mission_code = 'MSN-DEMO-001' THEN 1
       ELSE 2
     END), created_at DESC
     LIMIT 1`,
    [t.tenant_id, t.patient_profile_id, DEMO_KIRAN_MISSION_CODE]
  );

  tickCounter += 1;
  const sample = generateVitalSample({
    scenarioCode: 'stable',
    seed: 20261228,
    tickNumber: tickCounter,
    maxTicks: 1000,
    deviceId: DEMO_VITALS_DEVICE_ID,
  });

  await recordPatientVitalObservation(db, {
    tenantId: t.tenant_id,
    patientProfileId: t.patient_profile_id,
    careMissionId: missionRes.rows[0]?.id ?? null,
    deviceId: DEMO_VITALS_DEVICE_ID,
    sourceType: 'SIMULATED_DEMO',
    sourceName: DEMO_VITALS_SOURCE_NAME,
    sourceReference: `${DEMO_VITALS_DEVICE_ID}:tick-${tickCounter}`,
    scenarioCode: 'stable',
    tickNumber: tickCounter,
    heartRateBpm: sample.heartRateBpm,
    spo2Pct: sample.spo2Pct,
    systolicMmhg: sample.systolicMmhg,
    diastolicMmhg: sample.diastolicMmhg,
    respiratoryRate: sample.respiratoryRate,
    temperatureC: sample.temperatureC,
    bloodGlucoseMgdl: sample.bloodGlucoseMgdl,
    qualityStatus: 'VALID',
  });
}

export async function startVitalsDemoSimulator(): Promise<void> {
  if (env.NODE_ENV === 'production' || env.NODE_ENV === 'test' || !env.VITALS_SIMULATOR_ENABLED) {
    setVitalsSimulatorActive(false);
    return;
  }
  if (timer) return;

  try {
    const db = await getDatabaseClient();
    if (db) {
      const seedInfo = await seedDemoPatientVitals24h(db);
      if (seedInfo.seeded) {
        logger.info(
          { count: seedInfo.count, careMissionId: seedInfo.careMissionId },
          'Seeded 24h idempotent SIMULATED_DEMO vitals for flagship demo patient'
        );
      }
    }
  } catch (err) {
    logger.warn(
      { err: err instanceof Error ? err.message : 'unknown' },
      'Initial demo vitals seed skipped due to error'
    );
  }

  setVitalsSimulatorActive(true);
  timer = setInterval(() => {
    void runSingleSimulatorTick().catch((err) => {
      logger.warn(
        { err: err instanceof Error ? err.message : 'unknown' },
        'Demo vitals simulator tick failed'
      );
    });
  }, env.VITALS_SIMULATOR_INTERVAL_MS);
  timer.unref?.();

  logger.info(
    { intervalMs: env.VITALS_SIMULATOR_INTERVAL_MS },
    'Backend-owned SIMULATED_DEMO vitals simulator started'
  );
}

export function stopVitalsDemoSimulator(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
  setVitalsSimulatorActive(false);
}
