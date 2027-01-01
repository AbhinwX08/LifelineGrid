import { Router } from 'express';
import { createRateLimiter } from '../../common/middleware/rate-limit.js';
import { z } from 'zod';
import { getDatabaseClient } from '../../config/database.js';
import { AppError, Errors } from '../../common/errors/app-error.js';
import { sendSuccess } from '../../common/http/api-response.js';
import { getPrincipal, requireAuth } from '../../common/middleware/authenticate.js';
import { requireCsrf, requireRoles } from '../../common/middleware/authorize.js';
import { OptionalPaginationQuerySchema, validateRequest, validateUuidParam } from '../../common/middleware/validate.js';
import {
  assertNoClientTenantOverride,
  resolvePublicTenant,
} from './public-tenant.service.js';
import { MAX_SSE_CONNECTIONS, missionOutboxBus } from './mission.outbox.js';
import {
  AddParticipantSchema,
  AppendMissionEventSchema,
  CreateExceptionSchema,
  CreateMissionSchema,
  LocationInputSchema,
  TransitionMissionSchema,
} from './mission.schemas.js';
import {
  appendMissionEvent,
  createCareMission,
  getMissionDetail,
  getMissionTimeline,
  getPublicMissionStatus,
  listAccessibleMissions,
  transitionMission,
} from './mission.service.js';
import {
  acknowledgeHandover,
  acknowledgeMissionAssignment,
  completeHandover,
  escalateMission,
  ETA_SOURCE_STATES,
  initiateHandover,
  listOperationalMissions,
  recordHospitalArrival,
  requestDestinationChange,
  updateMissionEta,
} from './mission-lifecycle.service.js';

async function requireDb() {
  const db = await getDatabaseClient();
  if (!db) throw Errors.internal('Database is not initialized.');
  return db;
}

// -----------------------------------------------------------------------------
// /api/v1/missions (Authenticated & Role-Scoped Care Mission Orchestrator)
// -----------------------------------------------------------------------------
export const missionsRouter = Router();
missionsRouter.use(requireAuth);
missionsRouter.param('missionId', validateUuidParam('missionId'));

missionsRouter.post('/', requireCsrf, validateRequest({ body: CreateMissionSchema }), async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const resolvedSource =
    principal.role === 'PATIENT' ? 'PATIENT_PORTAL' : req.body.source;
  const result = await createCareMission(db, {
    tenantId: principal.tenantId,
    actorUserId: principal.userId,
    actorRole: principal.role,
    actorOrgId: principal.organizationId ?? null,
    ...req.body,
    source: resolvedSource,
  });
  sendSuccess(res, result.deduplicated ? 200 : 201, result);
});

missionsRouter.get('/', validateRequest({ query: OptionalPaginationQuerySchema }), async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const missions = await listAccessibleMissions(db, principal, {
    limit: req.query['limit'] !== undefined ? Number(req.query['limit']) : undefined,
    offset: req.query['offset'] !== undefined ? Number(req.query['offset']) : undefined,
    state: typeof req.query['state'] === 'string' ? req.query['state'] : undefined,
  });
  sendSuccess(res, 200, { missions });
});

missionsRouter.get('/operations/board', async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const missions = await listOperationalMissions(db, principal, {
    filter: typeof req.query['filter'] === 'string' ? req.query['filter'] : undefined,
  });
  sendSuccess(res, 200, { missions, deliveryMode: 'AUTHENTICATED_POLLING_OR_SSE' });
});

missionsRouter.post(
  '/:missionId/acknowledge',
  requireCsrf,
  requireRoles('AMBULANCE_CREW'),
  validateRequest({
    body: z.object({ note: z.string().trim().max(300).optional(), idempotencyKey: z.string().trim().min(3).max(120).optional() }).optional(),
  }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const out = await acknowledgeMissionAssignment(db, principal, String(req.params['missionId']), req.body);
    sendSuccess(res, 200, out);
  }
);

missionsRouter.post(
  '/:missionId/escalations',
  requireCsrf,
  requireRoles('AMBULANCE_CREW', 'DISPATCHER', 'HOSPITAL', 'ADMIN'),
  validateRequest({
    body: z.object({
      category: z.enum([
        'CONDITION_CHANGE_REPORTED',
        'OPERATIONAL_DELAY',
        'ROUTE_HAZARD',
        'EQUIPMENT_ISSUE',
        'HANDOVER_DELAY',
        'OTHER',
      ]),
      note: z.string().trim().min(3).max(400),
      idempotencyKey: z.string().trim().min(3).max(120).optional(),
    }),
  }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const out = await escalateMission(db, principal, String(req.params['missionId']), req.body);
    sendSuccess(res, out.deduplicated ? 200 : 201, out);
  }
);

missionsRouter.post(
  '/:missionId/eta',
  requireCsrf,
  requireRoles('AMBULANCE_CREW', 'DISPATCHER', 'ADMIN'),
  validateRequest({
    body: z
      .object({
        etaMinSeconds: z.number().int().min(0).max(86_400),
        etaMaxSeconds: z.number().int().min(0).max(86_400),
        etaSource: z.enum(ETA_SOURCE_STATES),
        lastLocationUpdatedAt: z.string().datetime().optional(),
        idempotencyKey: z.string().trim().min(3).max(120).optional(),
      })
      .refine((v) => v.etaMaxSeconds >= v.etaMinSeconds, {
        message: 'etaMaxSeconds must be >= etaMinSeconds.',
      }),
  }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const out = await updateMissionEta(db, principal, String(req.params['missionId']), req.body);
    sendSuccess(res, 200, out);
  }
);

missionsRouter.post(
  '/:missionId/destination-change',
  requireCsrf,
  requireRoles('DISPATCHER', 'ADMIN'),
  validateRequest({
    body: z.object({
      newReceivingHospitalId: z.string().uuid(),
      reason: z.string().trim().min(5).max(400),
      requiredCapabilityCode: z.string().trim().min(2).max(60).optional(),
      idempotencyKey: z.string().trim().min(3).max(120).optional(),
    }),
  }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const out = await requestDestinationChange(db, principal, String(req.params['missionId']), req.body);
    sendSuccess(res, 200, out);
  }
);

missionsRouter.post(
  '/:missionId/arrival',
  requireCsrf,
  requireRoles('HOSPITAL', 'AMBULANCE_CREW', 'DISPATCHER', 'ADMIN'),
  validateRequest({
    body: z.object({ note: z.string().trim().max(300).optional(), idempotencyKey: z.string().trim().min(3).max(120).optional() }).optional(),
  }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const out = await recordHospitalArrival(db, principal, String(req.params['missionId']), req.body);
    sendSuccess(res, 200, out);
  }
);

missionsRouter.post(
  '/:missionId/handover/initiate',
  requireCsrf,
  requireRoles('AMBULANCE_CREW', 'DISPATCHER', 'ADMIN'),
  validateRequest({
    body: z
      .object({
        handoverNotes: z.string().trim().max(400).optional(),
        outstandingIssue: z.string().trim().max(300).optional(),
        idempotencyKey: z.string().trim().min(3).max(120).optional(),
      })
      .optional(),
  }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const out = await initiateHandover(db, principal, String(req.params['missionId']), req.body);
    sendSuccess(res, 201, out);
  }
);

missionsRouter.post(
  '/:missionId/handover/acknowledge',
  requireCsrf,
  requireRoles('HOSPITAL'),
  validateRequest({
    body: z
      .object({
        note: z.string().trim().max(400).optional(),
        outstandingIssue: z.string().trim().max(300).optional(),
      })
      .optional(),
  }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const out = await acknowledgeHandover(db, principal, String(req.params['missionId']), req.body);
    sendSuccess(res, 200, out);
  }
);

missionsRouter.post(
  '/:missionId/handover/complete',
  requireCsrf,
  requireRoles('HOSPITAL'),
  validateRequest({
    body: z.object({ note: z.string().trim().max(400).optional() }).optional(),
  }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const out = await completeHandover(db, principal, String(req.params['missionId']), req.body);
    sendSuccess(res, 200, out);
  }
);

missionsRouter.get('/:missionId', async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const detail = await getMissionDetail(db, principal, String(req.params['missionId']));
  sendSuccess(res, 200, detail);
});

missionsRouter.post(
  '/:missionId/transitions',
  requireCsrf,
  validateRequest({ body: TransitionMissionSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const transitioned = await transitionMission(
      db,
      principal,
      String(req.params['missionId']),
      req.body
    );
    sendSuccess(res, 200, transitioned);
  }
);

missionsRouter.get(
  '/:missionId/timeline',
  validateRequest({ query: OptionalPaginationQuerySchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const timeline = await getMissionTimeline(db, principal, String(req.params['missionId']), {
      limit: req.query['limit'] !== undefined ? Number(req.query['limit']) : undefined,
      offset: req.query['offset'] !== undefined ? Number(req.query['offset']) : undefined,
    });
    sendSuccess(res, 200, { timeline });
  }
);

missionsRouter.post(
  '/:missionId/events',
  requireCsrf,
  validateRequest({ body: AppendMissionEventSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const result = await appendMissionEvent(
      db,
      principal,
      String(req.params['missionId']),
      req.body
    );
    sendSuccess(res, result.deduplicated ? 200 : 201, result);
  }
);

missionsRouter.post(
  '/:missionId/participants',
  requireCsrf,
  requireRoles('DISPATCHER', 'ADMIN'),
  validateRequest({ body: AddParticipantSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const missionId = String(req.params['missionId']);
    await getMissionDetail(db, principal, missionId);

    const orgCheck = await db.query(
      `SELECT 1 FROM organizations WHERE id = $1 AND tenant_id = $2`,
      [req.body.organizationId, principal.tenantId]
    );
    if (!orgCheck.rows[0]) {
      throw Errors.notFound('Participant organization not found in your tenant.');
    }
    if (req.body.userId) {
      const userCheck = await db.query(
        `SELECT 1 FROM users WHERE id = $1 AND tenant_id = $2`,
        [req.body.userId, principal.tenantId]
      );
      if (!userCheck.rows[0]) {
        throw Errors.notFound('Participant user not found in your tenant.');
      }
    }

    const inserted = await db.query(
      `INSERT INTO mission_participants (care_mission_id, organization_id, user_id, participant_role, access_scope)
       VALUES ($1,$2,$3,$4,$5)
       RETURNING id, organization_id, user_id, participant_role, access_scope, joined_at`,
      [missionId, req.body.organizationId, req.body.userId ?? null, req.body.participantRole, req.body.accessScope]
    );
    sendSuccess(res, 201, { participant: inserted.rows[0] });
  }
);

missionsRouter.get('/:missionId/participants', async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const missionId = String(req.params['missionId']);
  await getMissionDetail(db, principal, missionId);

  const list = await db.query(
    `SELECT mp.id, mp.participant_role, mp.access_scope, o.name AS organization_name, mp.joined_at
     FROM mission_participants mp
     JOIN organizations o ON o.id = mp.organization_id
     WHERE mp.care_mission_id = $1
     ORDER BY mp.joined_at ASC`,
    [missionId]
  );
  sendSuccess(res, 200, { participants: list.rows });
});

missionsRouter.patch(
  '/:missionId/location',
  requireCsrf,
  requireRoles('PATIENT', 'DISPATCHER', 'AMBULANCE_CREW', 'ADMIN'),
  validateRequest({ body: LocationInputSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const missionId = String(req.params['missionId']);
    await getMissionDetail(db, principal, missionId);

    const mRes = await db.query<{ location_record_id: string }>(
      `SELECT location_record_id FROM care_missions WHERE id = $1`,
      [missionId]
    );
    const locId = mRes.rows[0]!.location_record_id;
    const hasCoords = req.body.latitude != null && req.body.longitude != null;

    const updated = await db.query(
      `UPDATE incident_location_records
       SET location_label = $1,
           village_or_locality = COALESCE($2, village_or_locality),
           landmark_description = $3,
           latitude = $4,
           longitude = $5,
           location_confidence = $6,
           location_source = $7,
           captured_at = CURRENT_TIMESTAMP
       WHERE id = $8
       RETURNING location_label, landmark_description, latitude, longitude, location_confidence, location_source`,
      [
        req.body.locationLabel,
        req.body.villageOrLocality ?? null,
        req.body.landmarkDescription,
        req.body.latitude ?? null,
        req.body.longitude ?? null,
        req.body.locationConfidence ?? (hasCoords ? 'MEDIUM' : 'NONE'),
        req.body.locationSource ?? (hasCoords ? 'CALLER_PIN' : 'LANDMARK_ONLY'),
        locId,
      ]
    );

    await appendMissionEvent(db, principal, missionId, {
      eventType: 'location_updated',
      reason: 'Mission location updated with explicit confidence.',
      visibilityScope: 'CARE_TEAM',
      payload: { hasCoordinates: hasCoords },
      isOfflineOrigin: false,
    });

    sendSuccess(res, 200, { location: updated.rows[0] });
  }
);

missionsRouter.get('/:missionId/exceptions', async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const missionId = String(req.params['missionId']);
  await getMissionDetail(db, principal, missionId);

  const list = await db.query(
    `SELECT id, exception_type, severity, status, summary, detail, raised_at, resolved_at
     FROM mission_exceptions WHERE care_mission_id = $1 ORDER BY raised_at DESC`,
    [missionId]
  );
  sendSuccess(res, 200, { exceptions: list.rows });
});

missionsRouter.post(
  '/:missionId/exceptions',
  requireCsrf,
  requireRoles('DISPATCHER', 'AMBULANCE_CREW', 'HOSPITAL', 'ADMIN'),
  validateRequest({ body: CreateExceptionSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const missionId = String(req.params['missionId']);
    await getMissionDetail(db, principal, missionId);

    const created = await db.query(
      `INSERT INTO mission_exceptions (
         care_mission_id, tenant_id, exception_type, severity, summary, detail, raised_by_user_id
       ) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7)
       RETURNING id, exception_type, severity, status, summary, raised_at`,
      [
        missionId,
        principal.tenantId,
        req.body.exceptionType,
        req.body.severity,
        req.body.summary,
        JSON.stringify(req.body.detail),
        principal.userId,
      ]
    );
    sendSuccess(res, 201, { exception: created.rows[0] });
  }
);

// Role-scoped SSE stream with connection cap, event IDs, heartbeat & idempotent cleanup
missionsRouter.get('/:missionId/stream', async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const missionId = String(req.params['missionId']);
  await getMissionDetail(db, principal, missionId);

  if (missionOutboxBus.getActiveStreamCount() >= MAX_SSE_CONNECTIONS) {
    throw new AppError({
      statusCode: 503,
      code: 'SSE_CAPACITY_REACHED',
      message: 'Live stream capacity reached. Please use polling fallback.',
    });
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const seenEventIds = new Set<string>();
  const MAX_STREAM_SEEN = 500;

  const unsubscribe = missionOutboxBus.subscribe(missionId, (event) => {
    if (event.tenantId !== principal.tenantId) return;
    if (event.missionId !== missionId) return;
    if (
      principal.role === 'PATIENT' &&
      !['PUBLIC_STATUS', 'PATIENT_VISIBLE'].includes(event.visibilityScope)
    ) {
      return;
    }
    if (seenEventIds.has(event.eventId)) return;
    if (seenEventIds.size >= MAX_STREAM_SEEN) {
      const oldest = seenEventIds.values().next().value;
      if (oldest !== undefined) seenEventIds.delete(oldest);
    }
    seenEventIds.add(event.eventId);

    if (!res.writableEnded) {
      res.write(`id: ${event.eventId}\nevent: mission_event\ndata: ${JSON.stringify(event)}\n\n`);
    }
  });

  const keepAlive = setInterval(() => {
    if (!res.writableEnded) {
      res.write(`: heartbeat\n\n`);
    }
  }, 25_000);

  let cleaned = false;
  let unregisterCloser: () => void = () => {};
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    clearInterval(keepAlive);
    unsubscribe();
    unregisterCloser();
    if (!res.writableEnded) {
      res.end();
    }
  };
  unregisterCloser = missionOutboxBus.registerStreamCloser(cleanup);

  req.on('close', cleanup);
  res.on('close', cleanup);
});

// -----------------------------------------------------------------------------
// /api/v1/public (Zero-friction fallback contacts, synthetic intake, scoped status)
// -----------------------------------------------------------------------------
export const publicIntakeRouter = Router();

const intakeLimiter = createRateLimiter({
  name: 'public-intake',
  windowMs: 60_000,
  limit: 15,
});

publicIntakeRouter.get('/stats', async (req, res) => {
  assertNoClientTenantOverride(req);
  const db = await requireDb();
  const publicTenant = await resolvePublicTenant(db);
  const countsRes = await db.query<{
    organizations: string;
    hospitals: string;
    ambulances: string;
    missions: string;
    referrals: string;
  }>(
    `SELECT
       (SELECT COUNT(*)::text FROM organizations WHERE tenant_id = $1) AS organizations,
       (SELECT COUNT(*)::text FROM hospitals WHERE tenant_id = $1) AS hospitals,
       (SELECT COUNT(*)::text FROM ambulances WHERE tenant_id = $1) AS ambulances,
       (SELECT COUNT(*)::text FROM care_missions WHERE tenant_id = $1) AS missions,
       (SELECT COUNT(*)::text FROM referral_requests rr
        JOIN care_missions cm ON cm.id = rr.care_mission_id
        WHERE cm.tenant_id = $1) AS referrals`,
    [publicTenant.tenantId]
  );
  const row = countsRes.rows[0]!;
  sendSuccess(res, 200, {
    dataOrigin: publicTenant.isDemo ? 'SYNTHETIC_DEMO_ENVIRONMENT' : 'CONFIGURED_PUBLIC_NETWORK',
    deploymentScope: 'TRICITY_REGIONAL_DEMO',
    disclaimer:
      'Synthetic demonstration metrics only. Not verified real-world operating statistics.',
    counts: {
      organizations: Number(row.organizations),
      hospitals: Number(row.hospitals),
      ambulances: Number(row.ambulances),
      missions: Number(row.missions),
      referrals: Number(row.referrals),
    },
  });
});

publicIntakeRouter.get('/emergency-contacts', async (req, res) => {
  assertNoClientTenantOverride(req);
  const db = await requireDb();
  let jurisdiction =
    typeof req.query['jurisdiction'] === 'string' && req.query['jurisdiction'].trim().length > 0
      ? req.query['jurisdiction'].trim().slice(0, 40)
      : '';
  if (!jurisdiction) {
    const publicTenant = await resolvePublicTenant(db);
    jurisdiction = publicTenant.jurisdictionCode;
  }
  const contacts = await db.query(
    `SELECT jurisdiction_code, service_number, service_label, availability_note, priority_order
     FROM emergency_contact_configs
     WHERE jurisdiction_code = $1 AND is_active = TRUE
     ORDER BY priority_order ASC`,
    [jurisdiction]
  );
  sendSuccess(res, 200, {
    disclaimer:
      'Prototype only. Contact official emergency numbers directly; Lifeline Grid does not connect to 112/108.',
    contacts: contacts.rows,
  });
});

publicIntakeRouter.post(
  '/intake',
  intakeLimiter,
  (req, _res, next) => {
    assertNoClientTenantOverride(req);
    next();
  },
  validateRequest({
    body: CreateMissionSchema.pick({
      categoryCode: true,
      location: true,
      callbackReference: true,
      operationalNotes: true,
      idempotencyKey: true,
    }),
  }),
  async (req, res) => {
    const db = await requireDb();
    const publicTenant = await resolvePublicTenant(db);
    const result = await createCareMission(db, {
      tenantId: publicTenant.tenantId,
      actorUserId: null,
      actorRole: 'PUBLIC_CALLER',
      jurisdictionCode: publicTenant.jurisdictionCode,
      source: 'PUBLIC_SYNTHETIC_INTAKE',
      categoryCode: req.body.categoryCode,
      location: req.body.location,
      callbackReference: req.body.callbackReference,
      operationalNotes: req.body.operationalNotes,
      idempotencyKey: req.body.idempotencyKey,
    });
    sendSuccess(res, result.deduplicated ? 200 : 201, {
      missionCode: result.mission.mission_code,
      status: result.mission.current_state,
      publicStatusToken: 'publicStatusToken' in result ? result.publicStatusToken : undefined,
      publicStatusExpiresAt:
        'publicStatusExpiresAt' in result ? result.publicStatusExpiresAt : undefined,
      disclaimer:
        'Synthetic prototype intake only. For real emergencies call 112 immediately.',
    });
  }
);

publicIntakeRouter.get(
  '/missions/status',
  validateRequest({ query: z.object({ token: z.string().min(10) }) }),
  async (req, res) => {
    const db = await requireDb();
    const token = String(req.query['token']);
    const status = await getPublicMissionStatus(db, token);
    sendSuccess(res, 200, status);
  }
);
