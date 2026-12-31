import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../common/errors/app-error.js';
import { sendSuccess } from '../../common/http/api-response.js';
import { getPrincipal, requireAuth } from '../../common/middleware/authenticate.js';
import { requireCsrf, requireRoles } from '../../common/middleware/authorize.js';
import { getDatabaseClient, type DatabaseClient } from '../../config/database.js';
import {
  acknowledgeVitalAlert,
  AlertNoteSchema,
  AlertSeveritySchema,
  AlertStatusSchema,
  getPatientVitalAlertById,
  listPatientVitalAlerts,
  ResolveAlertSchema,
  resolveVitalAlert,
} from './patient-vital-alerts.service.js';
import {
  assertCanAccessMissionVitals,
  assertCanAccessPatientVitals,
  getDispatcherVitalsCoordination,
  getLatestPatientVitals,
  getPatientVitalsHistory,
  getVitalsOversightSummary,
  recordPatientVitalObservation,
  resolveOwnPatientProfile,
  type VitalRangeKey,
} from './patient-vitals.service.js';

const UuidSchema = z.string().uuid();
const RangeSchema = z.enum(['1h', '6h', '12h', '24h', '7d']).default('24h');
const SourceFilterSchema = z
  .enum(['ALL', 'REAL_DEVICE', 'MANUAL_ENTRY', 'CLINICAL_RECORD', 'SIMULATED_DEMO'])
  .default('ALL');

const ManualVitalEntrySchema = z
  .object({
    heartRateBpm: z.number().min(25).max(250).nullable().optional(),
    spo2Pct: z.number().min(40).max(100).nullable().optional(),
    systolicMmhg: z.number().min(50).max(260).nullable().optional(),
    diastolicMmhg: z.number().min(25).max(160).nullable().optional(),
    respiratoryRate: z.number().min(4).max(60).nullable().optional(),
    temperatureC: z.number().min(30).max(44).nullable().optional(),
    bloodGlucoseMgdl: z.number().min(20).max(600).nullable().optional(),
    sourceReference: z.string().trim().max(120).optional(),
  })
  .refine(
    (d) =>
      d.heartRateBpm != null ||
      d.spo2Pct != null ||
      d.systolicMmhg != null ||
      d.diastolicMmhg != null ||
      d.respiratoryRate != null ||
      d.temperatureC != null ||
      d.bloodGlucoseMgdl != null,
    { message: 'Provide at least one vital measurement value.' }
  )
  .refine(
    (d) =>
      d.systolicMmhg == null ||
      d.diastolicMmhg == null ||
      d.systolicMmhg > d.diastolicMmhg,
    { message: 'Systolic blood pressure must be greater than diastolic.' }
  );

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

export const vitalsRouter = Router();
vitalsRouter.use(requireAuth);

// 1. Authenticated Patient: own latest vitals
vitalsRouter.get('/me/latest', requireRoles('PATIENT'), async (_req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const patient = await resolveOwnPatientProfile(db, principal);
  if (!patient) {
    throw new AppError({
      statusCode: 404,
      code: 'PATIENT_PROFILE_NOT_FOUND',
      message: 'No patient profile is associated with this account.',
    });
  }
  const mRes = await db.query<{ id: string }>(
    `SELECT id FROM care_missions
     WHERE tenant_id = $1 AND patient_profile_id = $2
     ORDER BY (CASE WHEN current_state IN ('CLOSED','CANCELLED','MISSION_COMPLETED','MISSION_CANCELLED') THEN 1 ELSE 0 END), created_at DESC
     LIMIT 1`,
    [principal.tenantId, patient.id]
  );
  const data = await getLatestPatientVitals(db, principal.tenantId, patient.id, {
    patientRefCode: patient.patient_ref_code,
    patientDisplayName: patient.display_name,
    careMissionId: mRes.rows[0]?.id ?? null,
  });
  sendSuccess(res, 200, data);
});

// 2. Authenticated Patient: own historical readings
vitalsRouter.get('/me/history', requireRoles('PATIENT'), async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const patient = await resolveOwnPatientProfile(db, principal);
  if (!patient) {
    throw new AppError({
      statusCode: 404,
      code: 'PATIENT_PROFILE_NOT_FOUND',
      message: 'No patient profile is associated with this account.',
    });
  }
  const range = RangeSchema.safeParse(req.query['range']);
  const source = SourceFilterSchema.safeParse(req.query['source']);
  const data = await getPatientVitalsHistory(db, principal.tenantId, patient.id, {
    range: (range.success ? range.data : '24h') as VitalRangeKey,
    sourceType: source.success ? source.data : 'ALL',
  });
  sendSuccess(res, 200, data);
});

// 3. Authenticated Patient: record own manual reading
vitalsRouter.post('/me/manual', requireRoles('PATIENT'), requireCsrf, async (req, res) => {
  const parsed = ManualVitalEntrySchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: parsed.error.issues[0]?.message ?? 'Invalid vital measurement payload.',
    });
  }
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const patient = await resolveOwnPatientProfile(db, principal);
  if (!patient) {
    throw new AppError({
      statusCode: 404,
      code: 'PATIENT_PROFILE_NOT_FOUND',
      message: 'No patient profile is associated with this account.',
    });
  }
  const mRes = await db.query<{ id: string }>(
    `SELECT id FROM care_missions
     WHERE tenant_id = $1 AND patient_profile_id = $2
     ORDER BY (CASE WHEN current_state IN ('CLOSED','CANCELLED','MISSION_COMPLETED','MISSION_CANCELLED') THEN 1 ELSE 0 END), created_at DESC
     LIMIT 1`,
    [principal.tenantId, patient.id]
  );

  const row = await recordPatientVitalObservation(db, {
    tenantId: principal.tenantId,
    patientProfileId: patient.id,
    careMissionId: mRes.rows[0]?.id ?? null,
    deviceId: 'PATIENT-MANUAL-ENTRY',
    sourceType: 'MANUAL_ENTRY',
    sourceName: 'Patient Portal Manual Entry',
    sourceReference: parsed.data.sourceReference ?? `patient-manual:${principal.userId}`,
    enteredByUserId: principal.userId,
    heartRateBpm: parsed.data.heartRateBpm ?? null,
    spo2Pct: parsed.data.spo2Pct ?? null,
    systolicMmhg: parsed.data.systolicMmhg ?? null,
    diastolicMmhg: parsed.data.diastolicMmhg ?? null,
    respiratoryRate: parsed.data.respiratoryRate ?? null,
    temperatureC: parsed.data.temperatureC ?? null,
    bloodGlucoseMgdl: parsed.data.bloodGlucoseMgdl ?? null,
  });

  sendSuccess(res, 201, { observation: row });
});

// 4. Role-guarded patient-specific latest vitals (strict ownership & care-team check)
vitalsRouter.get('/patients/:patientProfileId/latest', async (req, res) => {
  const parsedId = UuidSchema.safeParse(req.params['patientProfileId']);
  if (!parsedId.success) {
    throw new AppError({ statusCode: 400, code: 'VALIDATION_ERROR', message: 'Invalid patient ID.' });
  }
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const authCtx = await assertCanAccessPatientVitals(db, principal, parsedId.data);
  const data = await getLatestPatientVitals(db, principal.tenantId, authCtx.patientProfileId, {
    patientRefCode: authCtx.patientRefCode,
    patientDisplayName: authCtx.displayName,
    careMissionId: authCtx.careMissionId,
  });
  sendSuccess(res, 200, data);
});

// 5. Role-guarded patient-specific history
vitalsRouter.get('/patients/:patientProfileId/history', async (req, res) => {
  const parsedId = UuidSchema.safeParse(req.params['patientProfileId']);
  if (!parsedId.success) {
    throw new AppError({ statusCode: 400, code: 'VALIDATION_ERROR', message: 'Invalid patient ID.' });
  }
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const authCtx = await assertCanAccessPatientVitals(db, principal, parsedId.data);
  const range = RangeSchema.safeParse(req.query['range']);
  const source = SourceFilterSchema.safeParse(req.query['source']);
  const data = await getPatientVitalsHistory(db, principal.tenantId, authCtx.patientProfileId, {
    range: (range.success ? range.data : '24h') as VitalRangeKey,
    sourceType: source.success ? source.data : 'ALL',
  });
  sendSuccess(res, 200, data);
});

// 6. Mission-scoped latest vitals (minimized coordination summary for DISPATCHER, full summary for care team)
vitalsRouter.get('/missions/:missionId/latest', async (req, res) => {
  const parsedId = UuidSchema.safeParse(req.params['missionId']);
  if (!parsedId.success) {
    throw new AppError({ statusCode: 400, code: 'VALIDATION_ERROR', message: 'Invalid mission ID.' });
  }
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const mission = await assertCanAccessMissionVitals(db, principal, parsedId.data);

  if (principal.role === 'DISPATCHER' || principal.role === 'ADMIN') {
    const coord = await getDispatcherVitalsCoordination(db, principal.tenantId, mission);
    sendSuccess(res, 200, coord);
    return;
  }

  if (!mission.patientProfileId) {
    throw new AppError({
      statusCode: 404,
      code: 'PATIENT_NOT_LINKED',
      message: 'No patient profile is linked to this Care Mission.',
    });
  }

  const data = await getLatestPatientVitals(db, principal.tenantId, mission.patientProfileId, {
    patientRefCode: mission.patientRefCode,
    patientDisplayName: mission.patientDisplayName,
    careMissionId: mission.missionId,
  });
  sendSuccess(res, 200, data);
});

// 7. Mission-scoped history (care team & owning patient only — denied to DISPATCHER)
vitalsRouter.get(
  '/missions/:missionId/history',
  requireRoles('PATIENT', 'AMBULANCE_CREW', 'CLINICIAN', 'HOSPITAL'),
  async (req, res) => {
    const parsedId = UuidSchema.safeParse(req.params['missionId']);
    if (!parsedId.success) {
      throw new AppError({ statusCode: 400, code: 'VALIDATION_ERROR', message: 'Invalid mission ID.' });
    }
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const mission = await assertCanAccessMissionVitals(db, principal, parsedId.data);
    if (!mission.patientProfileId) {
      sendSuccess(res, 200, {
        patientProfileId: null,
        range: '24h',
        sourceFilter: 'ALL',
        total: 0,
        observations: [],
      });
      return;
    }
    const range = RangeSchema.safeParse(req.query['range']);
    const source = SourceFilterSchema.safeParse(req.query['source']);
    const data = await getPatientVitalsHistory(db, principal.tenantId, mission.patientProfileId, {
      range: (range.success ? range.data : '24h') as VitalRangeKey,
      sourceType: source.success ? source.data : 'ALL',
    });
    sendSuccess(res, 200, data);
  }
);

// 8. Care-team manual entry attached to an authorized Care Mission
vitalsRouter.post(
  '/missions/:missionId/manual',
  requireRoles('AMBULANCE_CREW', 'CLINICIAN', 'HOSPITAL'),
  requireCsrf,
  async (req, res) => {
    const parsedId = UuidSchema.safeParse(req.params['missionId']);
    const parsed = ManualVitalEntrySchema.safeParse(req.body);
    if (!parsedId.success || !parsed.success) {
      throw new AppError({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: parsed.success
          ? 'Invalid mission ID.'
          : parsed.error.issues[0]?.message ?? 'Invalid vital measurement payload.',
      });
    }
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const mission = await assertCanAccessMissionVitals(db, principal, parsedId.data);
    if (!mission.patientProfileId) {
      throw new AppError({
        statusCode: 400,
        code: 'PATIENT_NOT_LINKED',
        message: 'Cannot record vitals on a mission without a linked patient profile.',
      });
    }
    const sourceType =
      principal.role === 'CLINICIAN' || principal.role === 'HOSPITAL'
        ? 'CLINICAL_RECORD'
        : 'MANUAL_ENTRY';
    const row = await recordPatientVitalObservation(db, {
      tenantId: principal.tenantId,
      patientProfileId: mission.patientProfileId,
      careMissionId: mission.missionId,
      deviceId: `${principal.role}-ENTRY`,
      sourceType,
      sourceName:
        sourceType === 'CLINICAL_RECORD'
          ? 'Authorized Clinical Entry'
          : 'Ambulance Crew Manual Entry',
      sourceReference: parsed.data.sourceReference ?? `mission:${mission.missionCode}`,
      enteredByUserId: principal.userId,
      heartRateBpm: parsed.data.heartRateBpm ?? null,
      spo2Pct: parsed.data.spo2Pct ?? null,
      systolicMmhg: parsed.data.systolicMmhg ?? null,
      diastolicMmhg: parsed.data.diastolicMmhg ?? null,
      respiratoryRate: parsed.data.respiratoryRate ?? null,
      temperatureC: parsed.data.temperatureC ?? null,
      bloodGlucoseMgdl: parsed.data.bloodGlucoseMgdl ?? null,
    });
    sendSuccess(res, 201, { observation: row });
  }
);

// 9. Admin oversight: source registry & simulator status (no PII / no full patient readings)
vitalsRouter.get('/sources/oversight', requireRoles('ADMIN'), async (_req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const summary = await getVitalsOversightSummary(db, principal.tenantId);
  sendSuccess(res, 200, summary);
});

// -----------------------------------------------------------------------------
// Workstream B — Patient Vital Alert Lifecycle (0022-0024)
// -----------------------------------------------------------------------------
vitalsRouter.get('/me/alerts', requireRoles('PATIENT'), async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const patient = await resolveOwnPatientProfile(db, principal);
  if (!patient) {
    throw new AppError({
      statusCode: 404,
      code: 'PATIENT_PROFILE_NOT_FOUND',
      message: 'No patient profile is associated with this account.',
    });
  }
  const statusParsed = AlertStatusSchema.safeParse(req.query['status']);
  const sevParsed = AlertSeveritySchema.safeParse(req.query['severity']);
  const limit = Number(req.query['limit'] ?? 50);
  const offset = Number(req.query['offset'] ?? 0);
  const data = await listPatientVitalAlerts(db, principal, patient.id, {
    status: statusParsed.success ? statusParsed.data : undefined,
    severity: sevParsed.success ? sevParsed.data : undefined,
    limit: Number.isFinite(limit) ? limit : 50,
    offset: Number.isFinite(offset) ? offset : 0,
  });
  sendSuccess(res, 200, data);
});

vitalsRouter.get('/patients/:patientProfileId/alerts', async (req, res) => {
  const pid = UuidSchema.safeParse(req.params['patientProfileId']);
  if (!pid.success) {
    throw new AppError({ statusCode: 400, code: 'VALIDATION_ERROR', message: 'Invalid patientProfileId.' });
  }
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const statusParsed = AlertStatusSchema.safeParse(req.query['status']);
  const sevParsed = AlertSeveritySchema.safeParse(req.query['severity']);
  const limit = Number(req.query['limit'] ?? 50);
  const offset = Number(req.query['offset'] ?? 0);
  const data = await listPatientVitalAlerts(db, principal, pid.data, {
    status: statusParsed.success ? statusParsed.data : undefined,
    severity: sevParsed.success ? sevParsed.data : undefined,
    limit: Number.isFinite(limit) ? limit : 50,
    offset: Number.isFinite(offset) ? offset : 0,
  });
  sendSuccess(res, 200, data);
});

vitalsRouter.get('/alerts/:alertId', async (req, res) => {
  const aid = UuidSchema.safeParse(req.params['alertId']);
  if (!aid.success) {
    throw new AppError({ statusCode: 400, code: 'VALIDATION_ERROR', message: 'Invalid alertId.' });
  }
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const alert = await getPatientVitalAlertById(db, principal, aid.data);
  sendSuccess(res, 200, { alert });
});

vitalsRouter.post('/alerts/:alertId/acknowledge', requireCsrf, async (req, res) => {
  const aid = UuidSchema.safeParse(req.params['alertId']);
  if (!aid.success) {
    throw new AppError({ statusCode: 400, code: 'VALIDATION_ERROR', message: 'Invalid alertId.' });
  }
  const bodyParsed = AlertNoteSchema.safeParse(req.body ?? {});
  if (!bodyParsed.success) {
    throw new AppError({ statusCode: 400, code: 'VALIDATION_ERROR', message: 'Invalid acknowledgement note.' });
  }
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const result = await acknowledgeVitalAlert(db, principal, aid.data, bodyParsed.data.note);
  sendSuccess(res, 200, result);
});

vitalsRouter.post('/alerts/:alertId/resolve', requireCsrf, async (req, res) => {
  const aid = UuidSchema.safeParse(req.params['alertId']);
  if (!aid.success) {
    throw new AppError({ statusCode: 400, code: 'VALIDATION_ERROR', message: 'Invalid alertId.' });
  }
  const bodyParsed = ResolveAlertSchema.safeParse(req.body ?? {});
  if (!bodyParsed.success) {
    throw new AppError({ statusCode: 400, code: 'VALIDATION_ERROR', message: 'Invalid resolution payload.' });
  }
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const result = await resolveVitalAlert(
    db,
    principal,
    aid.data,
    bodyParsed.data.status,
    bodyParsed.data.note
  );
  sendSuccess(res, 200, result);
});
