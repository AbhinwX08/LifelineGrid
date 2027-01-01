import { Router } from 'express';
import { AppError } from '../../common/errors/app-error.js';
import { sendSuccess } from '../../common/http/api-response.js';
import { resolveOptionalPrincipal, requireAuth, getPrincipal } from '../../common/middleware/authenticate.js';
import { requireRoles } from '../../common/middleware/authorize.js';
import { requireUuidParam } from '../../common/middleware/validate.js';
import { getDatabaseClient, type DatabaseClient } from '../../config/database.js';
import { env } from '../../config/env.js';
import {
  getRelayVehicleCrewIdentity,
  listRelayFleetVehicles,
} from './relay-fleet.service.js';
import {
  computeMissionSuitabilityScores,
  getVehicleScoreWithHistory,
  listFleetScores,
  SCORING_VERSION,
} from './ambulance-scoring.service.js';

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

export const relayFleetDiscoveryRouter = Router();

/**
 * GET /api/v1/fleet/relay/vehicles
 * Dynamic backend-driven ambulance fleet selector feed.
 * - Non-production demo mode: returns synthetic non-PII fleet catalog (no patient data, no secrets).
 * - Production mode: requires authenticated session and strictly scopes to principal.tenantId.
 */
relayFleetDiscoveryRouter.get('/vehicles', async (req, res) => {
  const db = await requireDb();
  const principal = await resolveOptionalPrincipal(req);
  const vehicles = await listRelayFleetVehicles(db, {
    tenantId: principal?.tenantId ?? null,
    currentUserId: principal?.userId ?? null,
  });

  sendSuccess(res, 200, {
    capturedAt: new Date().toISOString(),
    demoModeEnabled: env.NODE_ENV !== 'production',
    totalCount: vehicles.length,
    vehicles,
    dataProvenance: 'BACKEND_DATABASE_NON_PII_OPERATIONAL',
  });
});

/**
 * GET /api/v1/fleet/relay/vehicles/:ambulanceId/crew-identity
 * Returns the authoritative single crew identity mapped to the requested vehicle
 * so /relay/signup/:ambulanceId never hardcodes or guesses a crew account.
 */
relayFleetDiscoveryRouter.get('/vehicles/:ambulanceId/crew-identity', async (req, res) => {
  const db = await requireDb();
  const principal = await resolveOptionalPrincipal(req);
  const ambulanceId = String(req.params['ambulanceId'] ?? '');
  const crewMemberId =
    typeof req.query['crewMemberId'] === 'string' ? req.query['crewMemberId'] : null;
  const crewEmail =
    typeof req.query['email'] === 'string' ? req.query['email'] : null;
  const identity = await getRelayVehicleCrewIdentity(db, ambulanceId, {
    tenantId: principal?.tenantId ?? null,
    currentUserId: principal?.userId ?? null,
    crewMemberId,
    crewEmail,
  });
  sendSuccess(res, 200, identity);
});

/**
 * GET /api/v1/fleet/relay/scores
 * Computes explainable 0–100 ambulance performance scores & fleet rankings from real DB records.
 * Read-only — no manual score modification endpoint exists.
 */
relayFleetDiscoveryRouter.get('/scores', async (req, res) => {
  const db = await requireDb();
  const principal = await resolveOptionalPrincipal(req);
  const scores = await listFleetScores(db, {
    tenantId: principal?.tenantId ?? null,
    currentUserId: principal?.userId ?? null,
    persist: true,
  });

  sendSuccess(res, 200, {
    scoringVersion: SCORING_VERSION,
    capturedAt: new Date().toISOString(),
    demoModeEnabled: env.NODE_ENV !== 'production',
    totalCount: scores.length,
    scores,
    dataProvenance: 'BACKEND_POSTGRES_COMPUTED_NON_PII',
  });
});

/**
 * GET /api/v1/fleet/relay/vehicles/:ambulanceId/score
 * Detailed 8-criterion score breakdown + auditable persisted score snapshot history.
 */
relayFleetDiscoveryRouter.get('/vehicles/:ambulanceId/score', async (req, res) => {
  const db = await requireDb();
  const principal = await resolveOptionalPrincipal(req);
  const vehicleCodeOrId = String(req.params['ambulanceId'] ?? '');
  const result = await getVehicleScoreWithHistory(db, vehicleCodeOrId, {
    tenantId: principal?.tenantId ?? null,
    currentUserId: principal?.userId ?? null,
  });
  sendSuccess(res, 200, result);
});

/**
 * GET /api/v1/fleet/relay/scores/mission/:missionId
 * Authenticated mission-specific suitability scores paired with overall fleet scores
 * and strict mandatory eligibility gates (DISPATCHER / ADMIN only).
 */
relayFleetDiscoveryRouter.get(
  '/scores/mission/:missionId',
  requireAuth,
  requireRoles('DISPATCHER', 'ADMIN'),
  requireUuidParam('missionId'),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const result = await computeMissionSuitabilityScores(
      db,
      principal,
      String(req.params['missionId'] ?? '')
    );
    sendSuccess(res, 200, result);
  }
);
