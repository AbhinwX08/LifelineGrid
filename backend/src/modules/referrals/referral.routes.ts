import { Router } from 'express';
import { z } from 'zod';
import { getDatabaseClient } from '../../config/database.js';
import { Errors } from '../../common/errors/app-error.js';
import { sendSuccess } from '../../common/http/api-response.js';
import { getPrincipal, requireAuth } from '../../common/middleware/authenticate.js';
import { requireCsrf, requireRoles } from '../../common/middleware/authorize.js';
import { requireUuidParam, validateRequest, validateUuidParam } from '../../common/middleware/validate.js';
import { getHospitalRecommendationsForMission } from './hospital-matching.service.js';
import {
  acceptReferral,
  cancelReferral,
  createReferral,
  declineReferral,
  getMissionReferralTimeline,
  getMyHospitalIdentity,
  getMyNotifications,
  getReferralDetail,
  listHospitalIncomingReferrals,
  listMissionReferrals,
  requestClarification,
  respondClarification,
  updateArrivalStatus,
  updateReferralEta,
} from './referral.service.js';
import {
  ARRIVAL_STATUSES,
  CAPACITY_CONFIRMATION_STATES,
  DECLINE_REASON_CODES,
} from './referral.types.js';

function param(req: { params: Record<string, unknown> }, key: string): string {
  return String(req.params[key] ?? '');
}

async function requireDb() {
  const db = await getDatabaseClient();
  if (!db) throw Errors.internal('Database is not initialized.');
  return db;
}

const CreateReferralSchema = z.object({
  receivingHospitalId: z.string().uuid(),
  requiredCapabilityCode: z.string().trim().min(2).max(60).optional(),
  clinicalPriorityBasis: z.string().trim().max(400).optional(),
  requiredSetupTags: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
  operationalSummary: z.string().trim().max(500).optional(),
  affordabilityNote: z.string().trim().max(200).optional(),
  ttlMinutes: z.number().int().min(1).max(120).optional(),
  supersedeActivePendingId: z.string().uuid().optional(),
  idempotencyKey: z.string().trim().min(3).max(120).optional(),
});

const AcceptReferralSchema = z
  .object({
    expectedVersion: z.number().int().min(1).optional(),
    receivingInstructions: z.string().trim().max(500).optional(),
    capacityConfirmationState: z.enum(CAPACITY_CONFIRMATION_STATES).optional(),
  })
  .optional();

const DeclineReferralSchema = z.object({
  declineReasonCode: z.enum(DECLINE_REASON_CODES),
  explanation: z.string().trim().max(500).optional(),
  expectedVersion: z.number().int().min(1).optional(),
});

const ClarificationRequestSchema = z.object({
  question: z.string().trim().min(5).max(500),
});

const ClarificationResponseSchema = z.object({
  clarificationId: z.string().uuid().optional(),
  responseText: z.string().trim().min(3).max(500),
});

const CancelReferralSchema = z.object({
  reason: z.string().trim().min(3).max(400),
});

const UpdateEtaSchema = z
  .object({
    etaMinSeconds: z.number().int().min(0).max(86_400),
    etaMaxSeconds: z.number().int().min(0).max(86_400),
    etaSource: z.string().trim().max(80).optional(),
    isSimulatedEta: z.boolean().optional(),
  })
  .refine((v) => v.etaMaxSeconds >= v.etaMinSeconds, {
    message: 'etaMaxSeconds must be >= etaMinSeconds.',
  });

const UpdateArrivalSchema = z.object({
  arrivalStatus: z.enum(ARRIVAL_STATUSES),
});

// Mounted at /api/v1/missions/:missionId/hospitals
export const missionHospitalsRouter = Router({ mergeParams: true });
missionHospitalsRouter.use(
  requireAuth,
  requireRoles('DISPATCHER', 'ADMIN'),
  requireUuidParam('missionId')
);

missionHospitalsRouter.get('/recommendations', async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const data = await getHospitalRecommendationsForMission(
    db,
    principal.tenantId,
    param(req, 'missionId'),
    {
      requiredCapabilityCode:
        typeof req.query['requiredCapabilityCode'] === 'string'
          ? req.query['requiredCapabilityCode']
          : undefined,
    }
  );
  sendSuccess(res, 200, data);
});

// Mounted at /api/v1/missions/:missionId/referrals
export const missionReferralsRouter = Router({ mergeParams: true });
missionReferralsRouter.use(
  requireAuth,
  requireRoles('DISPATCHER', 'ADMIN'),
  requireUuidParam('missionId')
);

missionReferralsRouter.get('/', async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const referrals = await listMissionReferrals(db, principal, param(req, 'missionId'));
  sendSuccess(res, 200, { referrals });
});

missionReferralsRouter.post(
  '/',
  requireCsrf,
  validateRequest({ body: CreateReferralSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const result = await createReferral(db, principal, {
      missionId: param(req, 'missionId'),
      ...req.body,
    });
    sendSuccess(res, result.deduplicated ? 200 : 201, result);
  }
);

// Mounted at /api/v1/missions/:missionId/referral-timeline
export const missionReferralTimelineRouter = Router({ mergeParams: true });
missionReferralTimelineRouter.use(requireAuth, requireUuidParam('missionId'));

missionReferralTimelineRouter.get('/', async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const timeline = await getMissionReferralTimeline(db, principal, param(req, 'missionId'));
  sendSuccess(res, 200, timeline);
});

// Mounted at /api/v1/hospitals
export const hospitalReferralsRouter = Router();
hospitalReferralsRouter.use(requireAuth);
hospitalReferralsRouter.param('hospitalId', validateUuidParam('hospitalId'));

hospitalReferralsRouter.get('/:hospitalId/incoming-referrals', async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const sortRaw = typeof req.query['sort'] === 'string' ? req.query['sort'] : 'NEWEST';
  const sort =
    sortRaw === 'OLDEST_PENDING' || sortRaw === 'ETA' ? sortRaw : 'NEWEST';
  const referrals = await listHospitalIncomingReferrals(db, principal, param(req, 'hospitalId'), {
    status: typeof req.query['status'] === 'string' ? req.query['status'] : undefined,
    sort,
    limit: req.query['limit'] ? Number(req.query['limit']) : undefined,
    offset: req.query['offset'] ? Number(req.query['offset']) : undefined,
  });
  sendSuccess(res, 200, { referrals });
});

// Mounted at /api/v1/referrals
export const referralsRouter = Router();
referralsRouter.use(requireAuth);
referralsRouter.param('referralId', validateUuidParam('referralId'));

referralsRouter.get('/meta/my-hospital', requireRoles('HOSPITAL'), async (_req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const hospital = await getMyHospitalIdentity(db, principal);
  sendSuccess(res, 200, { hospital });
});

referralsRouter.get('/notifications/me', async (_req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const notifications = await getMyNotifications(db, principal);
  sendSuccess(res, 200, { notifications, deliveryMode: 'IN_APP_ONLY' });
});

referralsRouter.get('/:referralId', async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const referral = await getReferralDetail(db, principal, param(req, 'referralId'));
  sendSuccess(res, 200, { referral });
});

referralsRouter.post(
  '/:referralId/accept',
  requireCsrf,
  requireRoles('HOSPITAL'),
  validateRequest({ body: AcceptReferralSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const referral = await acceptReferral(
      db,
      principal,
      param(req, 'referralId'),
      req.body ?? {}
    );
    sendSuccess(res, 200, { referral });
  }
);

referralsRouter.post(
  '/:referralId/decline',
  requireCsrf,
  requireRoles('HOSPITAL'),
  validateRequest({ body: DeclineReferralSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const referral = await declineReferral(db, principal, param(req, 'referralId'), req.body);
    sendSuccess(res, 200, { referral });
  }
);

referralsRouter.post(
  '/:referralId/request-clarification',
  requireCsrf,
  requireRoles('HOSPITAL'),
  validateRequest({ body: ClarificationRequestSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const referral = await requestClarification(
      db,
      principal,
      param(req, 'referralId'),
      req.body.question
    );
    sendSuccess(res, 200, { referral });
  }
);

referralsRouter.post(
  '/:referralId/respond-clarification',
  requireCsrf,
  requireRoles('DISPATCHER', 'ADMIN'),
  validateRequest({ body: ClarificationResponseSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const referral = await respondClarification(db, principal, param(req, 'referralId'), req.body);
    sendSuccess(res, 200, { referral });
  }
);

referralsRouter.post(
  '/:referralId/cancel',
  requireCsrf,
  requireRoles('DISPATCHER', 'ADMIN'),
  validateRequest({ body: CancelReferralSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const referral = await cancelReferral(
      db,
      principal,
      param(req, 'referralId'),
      req.body.reason
    );
    sendSuccess(res, 200, { referral });
  }
);

referralsRouter.post(
  '/:referralId/eta',
  requireCsrf,
  requireRoles('DISPATCHER', 'ADMIN', 'AMBULANCE_CREW'),
  validateRequest({ body: UpdateEtaSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const referral = await updateReferralEta(db, principal, param(req, 'referralId'), req.body);
    sendSuccess(res, 200, { referral });
  }
);

referralsRouter.post(
  '/:referralId/arrival-status',
  requireCsrf,
  requireRoles('DISPATCHER', 'ADMIN', 'AMBULANCE_CREW', 'HOSPITAL'),
  validateRequest({ body: UpdateArrivalSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const referral = await updateArrivalStatus(
      db,
      principal,
      param(req, 'referralId'),
      req.body.arrivalStatus
    );
    sendSuccess(res, 200, { referral });
  }
);
