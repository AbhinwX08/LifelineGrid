import { Router } from 'express';
import { z } from 'zod';
import { getDatabaseClient } from '../../config/database.js';
import { Errors } from '../../common/errors/app-error.js';
import { sendSuccess } from '../../common/http/api-response.js';
import { getPrincipal, requireAuth } from '../../common/middleware/authenticate.js';
import { requireCsrf, requireRoles } from '../../common/middleware/authorize.js';
import { OptionalPaginationQuerySchema, validateRequest, validateUuidParam } from '../../common/middleware/validate.js';
import {
  acknowledgeLifecycleEscalation,
  CANCELLATION_REASON_CODES,
  decideMissionCancellation,
  dischargeClinicalEncounter,
  ENCOUNTER_DISPOSITION_CODES,
  HANDOVER_REVIEW_STATUSES,
  listCancellationRequests,
  listClinicalEncounters,
  listHandoverQueueForReview,
  listHandoverReviews,
  listLifecycleEscalations,
  openClinicalEncounter,
  requestMissionCancellation,
  respondCancellationClarification,
  reviewHandoverRecord,
  sweepLifecycleEscalations,
  WITHDRAWAL_REASON_CODES,
  withdrawAcceptedReferral,
} from './lifecycle-remediation.service.js';

async function requireDb() {
  const db = await getDatabaseClient();
  if (!db) throw Errors.internal('Database is not initialized.');
  return db;
}

export const lifecycleRouter = Router();
lifecycleRouter.use(requireAuth);
lifecycleRouter.param('missionId', validateUuidParam('missionId'));
lifecycleRouter.param('requestId', validateUuidParam('requestId'));
lifecycleRouter.param('referralId', validateUuidParam('referralId'));
lifecycleRouter.param('handoverId', validateUuidParam('handoverId'));
lifecycleRouter.param('encounterId', validateUuidParam('encounterId'));
lifecycleRouter.param('escalationId', validateUuidParam('escalationId'));

// -----------------------------------------------------------------------------
// L1: Patient Cancellation Request & Dispatcher Review
// -----------------------------------------------------------------------------
lifecycleRouter.post(
  '/missions/:missionId/cancellation-requests',
  requireCsrf,
  requireRoles('PATIENT'),
  validateRequest({
    body: z.object({
      reasonCode: z.enum(CANCELLATION_REASON_CODES),
      reasonDetail: z.string().trim().max(500).optional(),
      idempotencyKey: z.string().trim().min(3).max(120).optional(),
      reviewSlaMinutes: z.number().int().min(1).max(120).optional(),
    }),
  }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const out = await requestMissionCancellation(
      db,
      principal,
      String(req.params['missionId']),
      req.body
    );
    sendSuccess(res, out.deduplicated ? 200 : 201, out);
  }
);

lifecycleRouter.get(
  '/cancellation-requests',
  requireRoles('PATIENT', 'DISPATCHER', 'ADMIN'),
  validateRequest({ query: OptionalPaginationQuerySchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const requests = await listCancellationRequests(db, principal, {
      missionId: typeof req.query['missionId'] === 'string' ? req.query['missionId'] : undefined,
      status: typeof req.query['status'] === 'string' ? req.query['status'] : undefined,
      limit: req.query['limit'] !== undefined ? Number(req.query['limit']) : undefined,
    });
    sendSuccess(res, 200, { requests });
  }
);

lifecycleRouter.post(
  '/cancellation-requests/:requestId/decide',
  requireCsrf,
  requireRoles('DISPATCHER', 'ADMIN'),
  validateRequest({
    body: z.object({
      decision: z.enum(['ACCEPT', 'REJECT', 'REQUEST_CLARIFICATION', 'ESCALATE']),
      dispatcherNote: z.string().trim().max(500).optional(),
      clarificationQuestion: z.string().trim().max(500).optional(),
      expectedVersion: z.number().int().min(1).optional(),
      idempotencyKey: z.string().trim().min(3).max(120).optional(),
    }),
  }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const out = await decideMissionCancellation(
      db,
      principal,
      String(req.params['requestId']),
      req.body
    );
    sendSuccess(res, 200, out);
  }
);

lifecycleRouter.post(
  '/cancellation-requests/:requestId/respond',
  requireCsrf,
  requireRoles('PATIENT'),
  validateRequest({
    body: z.object({
      responseText: z.string().trim().min(2).max(500),
    }),
  }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const out = await respondCancellationClarification(
      db,
      principal,
      String(req.params['requestId']),
      req.body.responseText
    );
    sendSuccess(res, 200, out);
  }
);

// -----------------------------------------------------------------------------
// L2: Hospital Withdrawal of Accepted Referral
// -----------------------------------------------------------------------------
lifecycleRouter.post(
  '/referrals/:referralId/withdraw',
  requireCsrf,
  requireRoles('HOSPITAL'),
  validateRequest({
    body: z.object({
      withdrawalReasonCode: z.enum(WITHDRAWAL_REASON_CODES),
      explanation: z.string().trim().min(5).max(500),
      expectedVersion: z.number().int().min(1).optional(),
      idempotencyKey: z.string().trim().min(3).max(120).optional(),
    }),
  }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const out = await withdrawAcceptedReferral(
      db,
      principal,
      String(req.params['referralId']),
      req.body
    );
    sendSuccess(res, out.deduplicated ? 200 : 201, out);
  }
);

// -----------------------------------------------------------------------------
// L3: Clinician / Receiving Handover Review
// -----------------------------------------------------------------------------
lifecycleRouter.get(
  '/handovers/queue',
  requireRoles('CLINICIAN', 'HOSPITAL', 'DISPATCHER', 'ADMIN'),
  async (_req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const handovers = await listHandoverQueueForReview(db, principal);
    sendSuccess(res, 200, { handovers });
  }
);

lifecycleRouter.get(
  '/handovers/:handoverId/reviews',
  requireRoles('CLINICIAN', 'HOSPITAL', 'DISPATCHER', 'ADMIN', 'AMBULANCE_CREW'),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const reviews = await listHandoverReviews(db, principal, String(req.params['handoverId']));
    sendSuccess(res, 200, { reviews });
  }
);

lifecycleRouter.post(
  '/handovers/:handoverId/reviews',
  requireCsrf,
  requireRoles('CLINICIAN', 'HOSPITAL', 'ADMIN'),
  validateRequest({
    body: z.object({
      reviewStatus: z.enum(HANDOVER_REVIEW_STATUSES),
      reasonCode: z.string().trim().max(80).optional(),
      reviewNotes: z.string().trim().max(600).optional(),
      supersedesReviewId: z.string().uuid().optional(),
      idempotencyKey: z.string().trim().min(3).max(120).optional(),
    }),
  }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const out = await reviewHandoverRecord(
      db,
      principal,
      String(req.params['handoverId']),
      req.body
    );
    sendSuccess(res, out.deduplicated ? 200 : 201, out);
  }
);

// -----------------------------------------------------------------------------
// L4: Clinical Encounter Open & Discharge (Separate from bed/mission/referral)
// -----------------------------------------------------------------------------
lifecycleRouter.get(
  '/encounters',
  requireRoles('CLINICIAN', 'HOSPITAL', 'DISPATCHER', 'ADMIN'),
  validateRequest({ query: OptionalPaginationQuerySchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const encounters = await listClinicalEncounters(db, principal, {
      status: typeof req.query['status'] === 'string' ? req.query['status'] : undefined,
      limit: req.query['limit'] !== undefined ? Number(req.query['limit']) : undefined,
    });
    sendSuccess(res, 200, {
      encounters,
      separationNotice:
        'Clinical encounters are tracked independently from hospital bed ledger discharge, ambulance mission completion, referral closure, and emergency case closure.',
    });
  }
);

lifecycleRouter.post(
  '/encounters',
  requireCsrf,
  requireRoles('CLINICIAN', 'ADMIN'),
  validateRequest({
    body: z.object({
      careMissionId: z.string().uuid().optional(),
      patientProfileId: z.string().uuid().optional(),
      hospitalId: z.string().uuid(),
      handoverRecordId: z.string().uuid().optional(),
      initialStatus: z.enum(['OPEN', 'UNDER_OBSERVATION']).optional(),
      idempotencyKey: z.string().trim().min(3).max(120).optional(),
    }),
  }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const out = await openClinicalEncounter(db, principal, req.body);
    sendSuccess(res, out.deduplicated ? 200 : 201, out);
  }
);

lifecycleRouter.post(
  '/encounters/:encounterId/discharge',
  requireCsrf,
  requireRoles('CLINICIAN', 'ADMIN'),
  validateRequest({
    body: z.object({
      dispositionCode: z.enum(ENCOUNTER_DISPOSITION_CODES),
      dischargeSummary: z.string().trim().min(5).max(1000),
      followUpInstructions: z.string().trim().max(600).optional(),
      expectedVersion: z.number().int().min(1).optional(),
      idempotencyKey: z.string().trim().min(3).max(120).optional(),
    }),
  }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const out = await dischargeClinicalEncounter(
      db,
      principal,
      String(req.params['encounterId']),
      req.body
    );
    sendSuccess(res, 200, out);
  }
);

// -----------------------------------------------------------------------------
// L5: Lifecycle Escalations & Sweep Monitoring
// -----------------------------------------------------------------------------
lifecycleRouter.get(
  '/escalations',
  requireRoles('ADMIN', 'DISPATCHER'),
  validateRequest({ query: OptionalPaginationQuerySchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const out = await listLifecycleEscalations(db, principal, {
      status: typeof req.query['status'] === 'string' ? req.query['status'] : undefined,
      limit: req.query['limit'] !== undefined ? Number(req.query['limit']) : undefined,
    });
    sendSuccess(res, 200, out);
  }
);

lifecycleRouter.post(
  '/escalations/:escalationId/acknowledge',
  requireCsrf,
  requireRoles('ADMIN', 'DISPATCHER'),
  validateRequest({
    body: z.object({
      note: z.string().trim().min(3).max(400),
    }),
  }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const out = await acknowledgeLifecycleEscalation(
      db,
      principal,
      String(req.params['escalationId']),
      req.body.note
    );
    sendSuccess(res, 200, out);
  }
);

lifecycleRouter.post(
  '/escalations/sweep',
  requireCsrf,
  requireRoles('ADMIN'),
  async (_req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const out = await sweepLifecycleEscalations(db, principal.tenantId);
    sendSuccess(res, 200, out);
  }
);
