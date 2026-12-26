import { Router } from 'express';
import { z } from 'zod';
import { getDatabaseClient } from '../../config/database.js';
import { Errors } from '../../common/errors/app-error.js';
import { sendSuccess } from '../../common/http/api-response.js';
import { getPrincipal, requireAuth } from '../../common/middleware/authenticate.js';
import { requireCsrf, requireRoles } from '../../common/middleware/authorize.js';
import { requireUuidParam, validateRequest, validateUuidParam } from '../../common/middleware/validate.js';
import {
  acceptOrOverrideRecommendation,
  evaluateMissionRecommendations,
  getDistrictCoverageDetail,
  getDistrictCoverageList,
  getDistrictResources,
  getMissionRecommendations,
  getRecommendationById,
} from './ambulance-recommendation.service.js';

const EvaluateBodySchema = z
  .object({
    requiredVehicleCategory: z
      .enum(['FIRST_RESPONDER', 'BLS', 'ALS', 'ICU', 'NEONATAL'])
      .optional(),
    requiredCapabilities: z.array(z.string().trim().min(1).max(60)).max(10).optional(),
    requiredEquipmentCodes: z.array(z.string().trim().min(1).max(60)).max(15).optional(),
    changeReason: z.string().trim().min(3).max(400).optional(),
  })
  .optional();

const AcceptBodySchema = z.object({
  ambulanceId: z.string().uuid(),
  overrideReason: z.string().trim().max(400).optional(),
  idempotencyKey: z.string().trim().min(3).max(120).optional(),
});

const OverrideCoverageBodySchema = z.object({
  ambulanceId: z.string().uuid(),
  overrideReason: z.string().trim().min(5).max(400),
  idempotencyKey: z.string().trim().min(3).max(120).optional(),
});

async function requireDb() {
  const db = await getDatabaseClient();
  if (!db) throw Errors.internal('Database is not initialized.');
  return db;
}

export const missionRecommendationsRouter = Router({ mergeParams: true });
missionRecommendationsRouter.use(
  requireAuth,
  requireRoles('DISPATCHER', 'ADMIN'),
  requireUuidParam('missionId')
);
missionRecommendationsRouter.param('recommendationId', validateUuidParam('recommendationId'));

function param(req: { params: Record<string, unknown> }, key: string): string {
  return String(req.params[key] ?? '');
}

missionRecommendationsRouter.get('/', async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const recommendations = await getMissionRecommendations(
    db,
    principal,
    param(req, 'missionId')
  );
  sendSuccess(res, 200, { recommendations });
});

missionRecommendationsRouter.post(
  '/evaluate',
  requireCsrf,
  validateRequest({ body: EvaluateBodySchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const recommendation = await evaluateMissionRecommendations(
      db,
      principal,
      param(req, 'missionId'),
      req.body
    );
    sendSuccess(res, 201, { recommendation });
  }
);

missionRecommendationsRouter.get('/:recommendationId', async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const recommendation = await getRecommendationById(
    db,
    principal,
    param(req, 'missionId'),
    param(req, 'recommendationId')
  );
  sendSuccess(res, 200, { recommendation });
});

missionRecommendationsRouter.post(
  '/:recommendationId/accept',
  requireCsrf,
  validateRequest({ body: AcceptBodySchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const result = await acceptOrOverrideRecommendation(db, principal, {
      missionId: param(req, 'missionId'),
      recommendationId: param(req, 'recommendationId'),
      ambulanceId: req.body.ambulanceId,
      mode: 'ACCEPT',
      overrideReason: req.body.overrideReason,
      idempotencyKey: req.body.idempotencyKey,
    });
    sendSuccess(res, result.deduplicated ? 200 : 201, result);
  }
);

missionRecommendationsRouter.post(
  '/:recommendationId/override-coverage',
  requireCsrf,
  validateRequest({ body: OverrideCoverageBodySchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const result = await acceptOrOverrideRecommendation(db, principal, {
      missionId: param(req, 'missionId'),
      recommendationId: param(req, 'recommendationId'),
      ambulanceId: req.body.ambulanceId,
      mode: 'OVERRIDE_COVERAGE',
      overrideReason: req.body.overrideReason,
      idempotencyKey: req.body.idempotencyKey,
    });
    sendSuccess(res, result.deduplicated ? 200 : 201, result);
  }
);

missionRecommendationsRouter.post(
  '/:recommendationId/reassess',
  requireCsrf,
  validateRequest({ body: EvaluateBodySchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const recommendation = await evaluateMissionRecommendations(
      db,
      principal,
      param(req, 'missionId'),
      {
        ...req.body,
        changeReason:
          req.body?.changeReason ?? `Reassessment of recommendation ${param(req, 'recommendationId')}.`,
      }
    );
    sendSuccess(res, 201, { recommendation });
  }
);

export const coverageRouter = Router();
coverageRouter.use(requireAuth, requireRoles('DISPATCHER', 'ADMIN'));

coverageRouter.get('/districts', async (_req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const districts = await getDistrictCoverageList(db, principal);
  sendSuccess(res, 200, { districts });
});

coverageRouter.get('/districts/:districtId', async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const district = await getDistrictCoverageDetail(
    db,
    principal,
    String(req.params['districtId'])
  );
  sendSuccess(res, 200, { district });
});

coverageRouter.get('/districts/:districtId/resources', async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const data = await getDistrictResources(db, principal, String(req.params['districtId']));
  sendSuccess(res, 200, data);
});
