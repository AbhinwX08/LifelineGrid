import { Router } from 'express';
import { createRateLimiter } from '../../common/middleware/rate-limit.js';
import { z } from 'zod';
import { getDatabaseClient } from '../../config/database.js';
import { Errors } from '../../common/errors/app-error.js';
import { sendSuccess } from '../../common/http/api-response.js';
import { getPrincipal, requireAuth } from '../../common/middleware/authenticate.js';
import { requireCsrf, requireRoles } from '../../common/middleware/authorize.js';
import { validateRequest, validateUuidParam } from '../../common/middleware/validate.js';
import {
  FAMILY_REASON_CATEGORIES,
  getFamilyMissionStatusByToken,
  issueFamilyAccessToken,
  listFamilyReferralRequests,
  recordClinicianIndependentReview,
  reviewFamilyReferralRequest,
  revokeFamilyAccessToken,
  submitFamilySecondReferralRequest,
} from './family-referral.service.js';

async function requireDb() {
  const db = await getDatabaseClient();
  if (!db) throw Errors.internal('Database is not initialized.');
  return db;
}

const familyRateLimiter = createRateLimiter({
  name: 'public-family',
  windowMs: 60_000,
  limit: 20,
});

// Public limited-access family endpoints (authenticated via high-entropy hashed token!)
export const publicFamilyRouter = Router();
publicFamilyRouter.use(familyRateLimiter);

publicFamilyRouter.get(
  '/status',
  validateRequest({ query: z.object({ token: z.string().min(10) }) }),
  async (req, res) => {
    const db = await requireDb();
    const status = await getFamilyMissionStatusByToken(db, String(req.query['token']));
    sendSuccess(res, 200, status);
  }
);

publicFamilyRouter.post(
  '/second-referral',
  validateRequest({
    body: z.object({
      token: z.string().min(10),
      reasonCategory: z.enum(FAMILY_REASON_CATEGORIES),
      explanation: z.string().trim().max(400).optional(),
      idempotencyKey: z.string().trim().min(3).max(120).optional(),
    }),
  }),
  async (req, res) => {
    const db = await requireDb();
    const out = await submitFamilySecondReferralRequest(db, req.body.token, {
      reasonCategory: req.body.reasonCategory,
      explanation: req.body.explanation,
      idempotencyKey: req.body.idempotencyKey,
    });
    sendSuccess(res, out.deduplicated ? 200 : 201, out);
  }
);

// Authenticated dispatcher/admin/clinician management endpoints
export const familyReferralRouter = Router();
familyReferralRouter.use(requireAuth);
familyReferralRouter.param('missionId', validateUuidParam('missionId'));
familyReferralRouter.param('tokenId', validateUuidParam('tokenId'));
familyReferralRouter.param('requestId', validateUuidParam('requestId'));

familyReferralRouter.post(
  '/missions/:missionId/token',
  requireCsrf,
  requireRoles('DISPATCHER', 'ADMIN'),
  validateRequest({
    body: z.object({ ttlHours: z.number().int().min(1).max(72).optional() }).optional(),
  }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const out = await issueFamilyAccessToken(
      db,
      principal,
      String(req.params['missionId']),
      req.body?.ttlHours
    );
    sendSuccess(res, 201, out);
  }
);

familyReferralRouter.post(
  '/tokens/:tokenId/revoke',
  requireCsrf,
  requireRoles('DISPATCHER', 'ADMIN'),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const out = await revokeFamilyAccessToken(db, principal, String(req.params['tokenId']));
    sendSuccess(res, 200, out);
  }
);

familyReferralRouter.get(
  '/',
  requireRoles('DISPATCHER', 'ADMIN', 'CLINICIAN'),
  async (_req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const requests = await listFamilyReferralRequests(db, principal);
    sendSuccess(res, 200, { requests });
  }
);

familyReferralRouter.post(
  '/:requestId/review',
  requireCsrf,
  requireRoles('DISPATCHER', 'ADMIN'),
  validateRequest({
    body: z.object({
      action: z.enum([
        'ACKNOWLEDGE',
        'NEEDS_INFORMATION',
        'INITIATE_SECOND_REFERRAL',
        'DECLINE',
        'CLOSE',
      ]),
      reviewNote: z.string().trim().max(400).optional(),
      newReceivingHospitalId: z.string().uuid().optional(),
    }),
  }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const out = await reviewFamilyReferralRequest(
      db,
      principal,
      String(req.params['requestId']),
      req.body
    );
    sendSuccess(res, 200, out);
  }
);

familyReferralRouter.post(
  '/:requestId/clinician-review',
  requireCsrf,
  requireRoles('CLINICIAN'),
  validateRequest({
    body: z.object({
      reviewNote: z.string().trim().min(5).max(500),
    }),
  }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const out = await recordClinicianIndependentReview(
      db,
      principal,
      String(req.params['requestId']),
      req.body
    );
    sendSuccess(res, 200, out);
  }
);
