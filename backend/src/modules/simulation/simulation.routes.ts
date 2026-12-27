import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../common/errors/app-error.js';
import { sendSuccess } from '../../common/http/api-response.js';
import { getPrincipal, requireAuth } from '../../common/middleware/authenticate.js';
import { requireCsrf, requireRoles } from '../../common/middleware/authorize.js';
const UuidSchema = z.string().uuid();
import { getDatabaseClient, type DatabaseClient } from '../../config/database.js';
import { enqueueDomainEvent } from '../events/domain-outbox.service.js';
import {
  createSimulationRun,
  SPEED_INTERVAL_MS,
  startRunTimer,
  stepSimulationRun,
  stopRunTimer,
  type SimulationRunRow,
} from './simulation.service.js';
import { VITAL_SCENARIOS } from './vitals-engine.js';

async function requireDb(): Promise<DatabaseClient> {
  const db = await getDatabaseClient();
  if (!db) {
    throw new AppError({
      statusCode: 503,
      code: 'DATABASE_UNAVAILABLE',
      message: 'Database is not configured.',
    });
  }
  return db;
}

const StartRunSchema = z.object({
  scenarioCode: z.string().min(2).max(80).default('acute_cardiac_deterioration'),
  seed: z.number().int().min(1).max(2_000_000_000).optional(),
  speedMode: z.enum(['RAPID', 'NORMAL', 'SLOW', 'PAUSED', 'STEP']).optional().default('NORMAL'),
  maxTicks: z.number().int().min(5).max(120).optional(),
  patientProfileId: UuidSchema.optional(),
  careMissionId: UuidSchema.optional(),
  ambulanceId: UuidSchema.optional(),
  hospitalId: UuidSchema.optional(),
});

const ControlRunSchema = z.object({
  action: z.enum(['pause', 'resume', 'step', 'stop', 'speed']),
  speedMode: z.enum(['RAPID', 'NORMAL', 'SLOW', 'PAUSED', 'STEP']).optional(),
});

export const simulationRouter = Router();
simulationRouter.use(requireAuth);

// GET /api/v1/simulation/scenarios — List all 15 deterministic synthetic scenarios
simulationRouter.get('/scenarios', (_req, res) => {
  sendSuccess(res, 200, {
    isSimulatedOnly: true,
    scenarios: VITAL_SCENARIOS,
  });
});

// GET /api/v1/simulation/runs — Recent simulation runs in tenant scope
simulationRouter.get('/runs', requireRoles('ADMIN', 'DISPATCHER', 'CLINICIAN', 'AMBULANCE_CREW', 'HOSPITAL'), async (_req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const rows = await db.query<SimulationRunRow>(
    `SELECT * FROM simulation_runs WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 30`,
    [principal.tenantId]
  );
  sendSuccess(res, 200, { runs: rows.rows });
});

// GET /api/v1/simulation/runs/:runId/vitals — Time-series vitals for a simulation run
simulationRouter.get(
  '/runs/:runId/vitals',
  requireRoles('ADMIN', 'DISPATCHER', 'CLINICIAN', 'AMBULANCE_CREW', 'HOSPITAL'),
  async (req, res) => {
  const parsedId = UuidSchema.safeParse(req.params['runId']);
  if (!parsedId.success) {
    throw new AppError({ statusCode: 400, code: 'VALIDATION_ERROR', message: 'Invalid run ID.' });
  }
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const obs = await db.query(
    `SELECT id::text, device_id, scenario_code, tick_number, heart_rate_bpm, spo2_pct,
            systolic_mmhg, diastolic_mmhg, respiratory_rate, temperature_c,
            blood_glucose_mgdl, pain_score, consciousness_code, ecg_rhythm,
            ecg_waveform, quality_status, alert_flag, alert_summary, is_simulated, recorded_at
     FROM patient_vitals_observations
     WHERE simulation_run_id = $1 AND tenant_id = $2
     ORDER BY tick_number ASC
     LIMIT 200`,
    [parsedId.data, principal.tenantId]
  );
  sendSuccess(res, 200, {
    runId: parsedId.data,
    isSimulated: true,
    observations: obs.rows,
  });
});

// GET /api/v1/simulation/runs/:runId/replay — Merged chronological timeline for replay scrubber
simulationRouter.get('/runs/:runId/replay', requireRoles('ADMIN', 'DISPATCHER', 'CLINICIAN', 'HOSPITAL'), async (req, res) => {
  const parsedId = UuidSchema.safeParse(req.params['runId']);
  if (!parsedId.success) {
    throw new AppError({ statusCode: 400, code: 'VALIDATION_ERROR', message: 'Invalid run ID.' });
  }
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const runRes = await db.query<SimulationRunRow>(
    `SELECT * FROM simulation_runs WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
    [parsedId.data, principal.tenantId]
  );
  const run = runRes.rows[0];
  if (!run) {
    throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Simulation run not found.' });
  }
  const vitalsRes = await db.query(
    `SELECT tick_number, heart_rate_bpm, spo2_pct, systolic_mmhg, diastolic_mmhg,
            respiratory_rate, temperature_c, ecg_rhythm, quality_status, alert_flag,
            alert_summary, recorded_at
     FROM patient_vitals_observations
     WHERE simulation_run_id = $1
     ORDER BY tick_number ASC`,
    [run.id]
  );
  sendSuccess(res, 200, {
    run,
    frames: vitalsRes.rows,
    isSimulated: true,
  });
});

// POST /api/v1/simulation/runs — Start a new synthetic scenario run (ADMIN/DISPATCHER, non-production only)
simulationRouter.post('/runs', requireRoles('ADMIN', 'DISPATCHER'), requireCsrf, async (req, res) => {
  if (process.env['NODE_ENV'] === 'production') {
    throw new AppError({
      statusCode: 403,
      code: 'SIMULATION_DISABLED_IN_PRODUCTION',
      message: 'Synthetic scenario controls are disabled in production mode.',
    });
  }
  const parsed = StartRunSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError({ statusCode: 400, code: 'VALIDATION_ERROR', message: 'Invalid simulation parameters.' });
  }
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const run = await createSimulationRun(db, {
    tenantId: principal.tenantId,
    scenarioCode: parsed.data.scenarioCode,
    seed: parsed.data.seed,
    speedMode: parsed.data.speedMode,
    maxTicks: parsed.data.maxTicks,
    patientProfileId: parsed.data.patientProfileId,
    careMissionId: parsed.data.careMissionId,
    ambulanceId: parsed.data.ambulanceId,
    hospitalId: parsed.data.hospitalId,
    createdByUserId: principal.userId,
  });
  sendSuccess(res, 201, { run });
});

// POST /api/v1/simulation/runs/:runId/control — Pause, Resume, Step, Stop, or Change Speed
simulationRouter.post('/runs/:runId/control', requireRoles('ADMIN', 'DISPATCHER'), requireCsrf, async (req, res) => {
  if (process.env['NODE_ENV'] === 'production') {
    throw new AppError({
      statusCode: 403,
      code: 'SIMULATION_DISABLED_IN_PRODUCTION',
      message: 'Synthetic scenario controls are disabled in production mode.',
    });
  }
  const parsedId = UuidSchema.safeParse(req.params['runId']);
  const parsedBody = ControlRunSchema.safeParse(req.body);
  if (!parsedId.success || !parsedBody.success) {
    throw new AppError({ statusCode: 400, code: 'VALIDATION_ERROR', message: 'Invalid run ID or control action.' });
  }
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const runId = parsedId.data;
  const { action, speedMode } = parsedBody.data;

  if (action === 'step') {
    const stepped = await stepSimulationRun(db, runId, principal.tenantId);
    if (!stepped) {
      throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Active simulation run not found.' });
    }
    sendSuccess(res, 200, stepped);
    return;
  }

  if (action === 'pause') {
    stopRunTimer(runId);
    const updated = await db.withTransaction(async (tx) => {
      const r = await tx.query<SimulationRunRow>(
        `UPDATE simulation_runs SET status = 'PAUSED', paused_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
         WHERE id = $1 AND tenant_id = $2 AND status NOT IN ('COMPLETED','STOPPED') RETURNING *`,
        [runId, principal.tenantId]
      );
      if (r.rows[0]) {
        await enqueueDomainEvent(tx, {
          tenantId: principal.tenantId,
          eventType: 'simulation.paused',
          channelScope: 'TENANT',
          visibilityScope: 'PUBLIC_STATUS',
          payload: { runId },
          isSimulated: true,
        });
      }
      return r.rows[0];
    });
    if (!updated) throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Simulation run not found.' });
    sendSuccess(res, 200, { run: updated });
    return;
  }

  if (action === 'stop') {
    stopRunTimer(runId);
    const updated = await db.withTransaction(async (tx) => {
      const r = await tx.query<SimulationRunRow>(
        `UPDATE simulation_runs SET status = 'STOPPED', updated_at = CURRENT_TIMESTAMP
         WHERE id = $1 AND tenant_id = $2 AND status NOT IN ('COMPLETED','STOPPED') RETURNING *`,
        [runId, principal.tenantId]
      );
      return r.rows[0];
    });
    if (!updated) throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Simulation run not found.' });
    sendSuccess(res, 200, { run: updated });
    return;
  }

  if (action === 'resume' || action === 'speed') {
    const mode = speedMode ?? 'NORMAL';
    const interval = SPEED_INTERVAL_MS[mode];
    const updated = await db.withTransaction(async (tx) => {
      const r = await tx.query<SimulationRunRow>(
        `UPDATE simulation_runs
         SET status = CASE WHEN status IN ('COMPLETED','STOPPED') THEN status ELSE 'RUNNING' END,
             speed_mode = $3,
             tick_interval_ms = $4,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $1 AND tenant_id = $2 RETURNING *`,
        [runId, principal.tenantId, mode, interval]
      );
      if (r.rows[0] && action === 'resume') {
        await enqueueDomainEvent(tx, {
          tenantId: principal.tenantId,
          eventType: 'simulation.resumed',
          channelScope: 'TENANT',
          visibilityScope: 'PUBLIC_STATUS',
          payload: { runId, speedMode: mode },
          isSimulated: true,
        });
      }
      return r.rows[0];
    });
    if (!updated) throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Simulation run not found.' });
    if (updated.status === 'RUNNING') {
      startRunTimer(updated.id, updated.tick_interval_ms);
    }
    sendSuccess(res, 200, { run: updated });
  }
});
