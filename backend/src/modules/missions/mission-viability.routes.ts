import { Router } from 'express';
import { z } from 'zod';
import { getDatabaseClient } from '../../config/database.js';
import { Errors } from '../../common/errors/app-error.js';
import { sendSuccess } from '../../common/http/api-response.js';
import { getPrincipal, requireAuth } from '../../common/middleware/authenticate.js';
import { requireCsrf, requireRoles } from '../../common/middleware/authorize.js';
import {
  requireUuidParam,
  validateRequest,
  validateUuidParam,
} from '../../common/middleware/validate.js';
import {
  acknowledgeViabilityAlert,
  evaluateAndPersistMissionViability,
  evaluateMissionViability,
  getViabilityMonitoringHealth,
  sweepActiveMissionsViability,
} from './mission-viability.service.js';

function param(req: { params: Record<string, unknown> }, key: string): string {
  return String(req.params[key] ?? '');
}

async function requireDb() {
  const db = await getDatabaseClient();
  if (!db) throw Errors.internal('Database is not initialized.');
  return db;
}

const AcknowledgeAlertSchema = z
  .object({
    note: z.string().trim().max(400).optional(),
  })
  .optional();

const SweepSchema = z
  .object({
    limit: z.number().int().min(1).max(100).optional(),
  })
  .optional();

// Mounted at /api/v1/missions/:missionId/viability
export const missionViabilityRouter = Router({ mergeParams: true });
missionViabilityRouter.use(
  requireAuth,
  requireRoles('DISPATCHER', 'ADMIN', 'CLINICIAN', 'HOSPITAL', 'AMBULANCE_CREW'),
  requireUuidParam('missionId')
);
missionViabilityRouter.param('alertId', validateUuidParam('alertId'));

missionViabilityRouter.get('/', async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const report = await evaluateMissionViability(
    db,
    principal.tenantId,
    param(req, 'missionId')
  );
  sendSuccess(res, 200, report);
});

missionViabilityRouter.post(
  '/evaluate',
  requireCsrf,
  requireRoles('DISPATCHER', 'ADMIN'),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const report = await evaluateAndPersistMissionViability(
      db,
      principal,
      param(req, 'missionId'),
      { triggerSource: 'MANUAL_API' }
    );
    sendSuccess(res, 200, report);
  }
);

missionViabilityRouter.post(
  '/alerts/:alertId/acknowledge',
  requireCsrf,
  requireRoles('DISPATCHER', 'ADMIN', 'HOSPITAL', 'CLINICIAN'),
  validateRequest({ body: AcknowledgeAlertSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const alert = await acknowledgeViabilityAlert(
      db,
      principal,
      param(req, 'missionId'),
      String(req.params['alertId'] ?? ''),
      req.body?.note
    );
    sendSuccess(res, 200, {
      alert,
      notice: 'Alert acknowledged. The underlying operational condition remains unresolved until re-evaluation confirms recovery.',
    });
  }
);

// Mounted at /api/v1/viability
export const viabilityMonitoringRouter = Router();
viabilityMonitoringRouter.use(requireAuth, requireRoles('DISPATCHER', 'ADMIN'));

viabilityMonitoringRouter.get('/health', (_req, res) => {
  sendSuccess(res, 200, getViabilityMonitoringHealth());
});

viabilityMonitoringRouter.post(
  '/sweep',
  requireCsrf,
  validateRequest({ body: SweepSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const outcome = await sweepActiveMissionsViability(db, principal, {
      limit: req.body?.limit,
    });
    sendSuccess(res, 200, outcome);
  }
);
