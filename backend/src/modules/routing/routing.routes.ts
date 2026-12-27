import { Router } from 'express';
import { z } from 'zod';
import { AppError, Errors } from '../../common/errors/app-error.js';
import { sendSuccess } from '../../common/http/api-response.js';
import { getPrincipal, requireAuth } from '../../common/middleware/authenticate.js';
import { requireCsrf, requireRoles } from '../../common/middleware/authorize.js';
import { getDatabaseClient } from '../../config/database.js';
import { env } from '../../config/env.js';
import { createOsrmRoutingProvider, getRoutingProvider } from '../allocation/routing-provider.js';
import {
  calculateAndPersistMissionRoute,
  createTrafficAssistanceRequest,
  evaluateAndRecordRouteDeviation,
  getMissionRouteIntelligence,
  listTrafficAssistanceRequests,
  recordTrafficAssistanceResponse,
  selectMissionRouteAlternative,
} from './route-intelligence.service.js';

const UuidSchema = z.string().uuid();

const CalculateRouteSchema = z.object({
  originLat: z.number().min(-90).max(90),
  originLng: z.number().min(-180).max(180),
  destLat: z.number().min(-90).max(90),
  destLng: z.number().min(-180).max(180),
  alternatives: z.boolean().optional().default(true),
  transportMode: z.enum(['driving', 'emergency_advisory']).optional().default('driving'),
  /** Explicitly opt into public OSRM demo endpoint for controlled demos if no self-hosted URL is configured. */
  usePublicOsrmDemo: z.boolean().optional().default(false),
});

const MissionRouteCalculateSchema = z.object({
  changeReason: z.string().trim().min(3).max(240).optional(),
  alternatives: z.boolean().optional().default(true),
  transportMode: z.enum(['driving', 'emergency_advisory']).optional().default('driving'),
  usePublicOsrmDemo: z.boolean().optional().default(false),
});

const DeviationCheckSchema = z.object({
  thresholdMeters: z.number().min(50).max(10_000).optional(),
  accuracyMeters: z.number().min(0).max(5_000).nullable().optional(),
});

const SelectAlternativeSchema = z.object({
  reason: z.string().trim().min(3).max(240),
});

const CreateTrafficAssistanceSchema = z.object({
  routeLegId: z.string().uuid().nullable().optional(),
  intendedRecipientAuthority: z.string().trim().min(2).max(160),
  corridorSummary: z.string().trim().min(3).max(240),
  reason: z.string().trim().min(5).max(500),
  communicationMethod: z.string().trim().min(2).max(80).optional(),
});

const TrafficResponseSchema = z.object({
  respondingAuthority: z.string().trim().min(2).max(160),
  responseState: z.enum(['ACKNOWLEDGED', 'APPROVED', 'DENIED', 'NO_RESPONSE']),
  reason: z.string().trim().max(500).optional(),
  referenceIdentifier: z.string().trim().max(120).optional(),
});

async function requireDb() {
  const db = await getDatabaseClient();
  if (!db) throw Errors.internal('Database is not initialized.');
  return db;
}

function parseUuid(raw: unknown, label: string): string {
  const parsed = UuidSchema.safeParse(raw);
  if (!parsed.success) throw Errors.badRequest(`Invalid ${label}.`);
  return parsed.data;
}

export const routingRouter = Router();
routingRouter.use(requireAuth);

// GET /api/v1/routing/status
routingRouter.get(
  '/status',
  requireRoles('DISPATCHER', 'AMBULANCE_CREW', 'HOSPITAL', 'ADMIN'),
  (_req, res) => {
    const active = getRoutingProvider();
    sendSuccess(res, 200, {
      mode: env.ROUTING_PROVIDER_MODE,
      activeProvider: active.name,
      isVerifiedExternal: active.isVerifiedExternal,
      selfHostedConfigured: Boolean(env.ROUTING_BASE_URL),
      trafficProviderMode: env.TRAFFIC_PROVIDER_MODE,
      note: active.isVerifiedExternal
        ? 'Road-network routing active via OSRM.'
        : 'No OSRM endpoint configured; using deterministic Haversine straight-line fallback unless controlled demo is requested.',
    });
  }
);

// POST /api/v1/routing/calculate
routingRouter.post(
  '/calculate',
  requireCsrf,
  requireRoles('DISPATCHER', 'AMBULANCE_CREW', 'HOSPITAL', 'ADMIN'),
  async (req, res) => {
    const parsed = CalculateRouteSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Invalid routing coordinates.',
        details: parsed.error.issues,
      });
    }

    const provider =
      !env.ROUTING_BASE_URL && parsed.data.usePublicOsrmDemo
        ? createOsrmRoutingProvider('https://router.project-osrm.org')
        : getRoutingProvider();

    const route = await provider.calculate(parsed.data);
    sendSuccess(res, 200, {
      route,
      disclaimer:
        'Route geometry may use OpenStreetMap/OSRM road data; ambulance movement and mission ETA remain simulated.',
    });
  }
);

// GET /api/v1/routing/missions/:missionId/route
// Role-aware: PATIENT receives minimal stripped view (no internal provider metadata).
routingRouter.get(
  '/missions/:missionId/route',
  requireRoles('DISPATCHER', 'AMBULANCE_CREW', 'HOSPITAL', 'CLINICIAN', 'ADMIN', 'PATIENT'),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const missionId = parseUuid(req.params['missionId'], 'mission ID');
    const data = await getMissionRouteIntelligence(db, principal, missionId);
    sendSuccess(res, 200, data);
  }
);

// POST /api/v1/routing/missions/:missionId/route/calculate
routingRouter.post(
  '/missions/:missionId/route/calculate',
  requireCsrf,
  requireRoles('DISPATCHER', 'AMBULANCE_CREW', 'ADMIN'),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const missionId = parseUuid(req.params['missionId'], 'mission ID');
    const parsed = MissionRouteCalculateSchema.safeParse(req.body ?? {});
    if (!parsed.success) throw Errors.badRequest('Invalid route calculation options.');
    const result = await calculateAndPersistMissionRoute(db, principal, missionId, parsed.data);
    sendSuccess(res, 200, result);
  }
);

// POST /api/v1/routing/missions/:missionId/route/deviation-check
routingRouter.post(
  '/missions/:missionId/route/deviation-check',
  requireCsrf,
  requireRoles('DISPATCHER', 'AMBULANCE_CREW', 'ADMIN'),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const missionId = parseUuid(req.params['missionId'], 'mission ID');
    const parsed = DeviationCheckSchema.safeParse(req.body ?? {});
    if (!parsed.success) throw Errors.badRequest('Invalid deviation check options.');
    const evaluation = await evaluateAndRecordRouteDeviation(db, principal, missionId, parsed.data);
    sendSuccess(res, 200, { missionId, evaluation });
  }
);

// POST /api/v1/routing/missions/:missionId/route/alternatives/:alternativeId/select
routingRouter.post(
  '/missions/:missionId/route/alternatives/:alternativeId/select',
  requireCsrf,
  requireRoles('DISPATCHER', 'AMBULANCE_CREW', 'ADMIN'),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const missionId = parseUuid(req.params['missionId'], 'mission ID');
    const alternativeId = parseUuid(req.params['alternativeId'], 'alternative ID');
    const parsed = SelectAlternativeSchema.safeParse(req.body ?? {});
    if (!parsed.success) throw Errors.badRequest('A reason (3–240 chars) is required to select an alternative route.');
    const result = await selectMissionRouteAlternative(
      db,
      principal,
      missionId,
      alternativeId,
      parsed.data.reason
    );
    sendSuccess(res, 200, result);
  }
);

// GET /api/v1/routing/missions/:missionId/traffic-assistance
routingRouter.get(
  '/missions/:missionId/traffic-assistance',
  requireRoles('DISPATCHER', 'AMBULANCE_CREW', 'HOSPITAL', 'ADMIN'),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const missionId = parseUuid(req.params['missionId'], 'mission ID');
    const requests = await listTrafficAssistanceRequests(db, principal.tenantId, missionId);
    sendSuccess(res, 200, {
      missionId,
      externalIntegrationStatus: 'MANUAL_COORDINATION_ONLY',
      requests,
    });
  }
);

// POST /api/v1/routing/missions/:missionId/traffic-assistance
routingRouter.post(
  '/missions/:missionId/traffic-assistance',
  requireCsrf,
  requireRoles('DISPATCHER', 'ADMIN'),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const missionId = parseUuid(req.params['missionId'], 'mission ID');
    const parsed = CreateTrafficAssistanceSchema.safeParse(req.body ?? {});
    if (!parsed.success) throw Errors.badRequest('Invalid traffic assistance request payload.');
    const created = await createTrafficAssistanceRequest(db, principal, missionId, parsed.data);
    sendSuccess(res, 201, created);
  }
);

// POST /api/v1/routing/traffic-assistance/:requestId/responses
routingRouter.post(
  '/traffic-assistance/:requestId/responses',
  requireCsrf,
  requireRoles('DISPATCHER', 'ADMIN'),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const requestId = parseUuid(req.params['requestId'], 'traffic assistance request ID');
    const parsed = TrafficResponseSchema.safeParse(req.body ?? {});
    if (!parsed.success) throw Errors.badRequest('Invalid traffic authority response payload.');
    const recorded = await recordTrafficAssistanceResponse(db, principal, requestId, parsed.data);
    sendSuccess(res, 201, recorded);
  }
);
