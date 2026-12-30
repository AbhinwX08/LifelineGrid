import { Router } from 'express';
import { getDatabaseClient } from '../../config/database.js';
import { Errors } from '../../common/errors/app-error.js';
import { sendSuccess } from '../../common/http/api-response.js';
import { getPrincipal, requireAuth } from '../../common/middleware/authenticate.js';
import { requireCsrf, requireRoles } from '../../common/middleware/authorize.js';
import { createRateLimiter } from '../../common/middleware/rate-limit.js';
import { validateRequest } from '../../common/middleware/validate.js';
import { AiReviewSubmissionSchema, AiRunRequestSchema } from './ai-contracts.js';
import {
  executeAiAssistTask,
  listAiCapabilities,
  recordAiHumanReview,
} from './ai-orchestrator.service.js';

async function requireDb() {
  const db = await getDatabaseClient();
  if (!db) throw Errors.internal('Database is not initialized.');
  return db;
}

const aiAssistRateLimiter = createRateLimiter({
  name: 'ai-assist',
  windowMs: 60_000,
  limit: 40,
});

export const aiAssistRouter = Router();
aiAssistRouter.use(
  requireAuth,
  requireRoles('PATIENT', 'DISPATCHER', 'AMBULANCE_CREW', 'HOSPITAL', 'CLINICIAN', 'ADMIN'),
  aiAssistRateLimiter
);

// GET /api/v1/ai-assist/capabilities
aiAssistRouter.get('/capabilities', (_req, res) => {
  sendSuccess(res, 200, listAiCapabilities());
});

// POST /api/v1/ai-assist/run
aiAssistRouter.post(
  '/run',
  requireCsrf,
  validateRequest({ body: AiRunRequestSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const result = await executeAiAssistTask(db, principal, req.body);
    sendSuccess(res, 200, result);
  }
);

// POST /api/v1/ai-assist/reviews
aiAssistRouter.post(
  '/reviews',
  requireCsrf,
  validateRequest({ body: AiReviewSubmissionSchema }),
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const review = await recordAiHumanReview(db, principal, req.body);
    sendSuccess(res, 201, review);
  }
);
