import { Router } from 'express';
import { z } from 'zod';
import { getDatabaseClient } from '../../config/database.js';
import { env } from '../../config/env.js';
import { AppError, Errors } from '../../common/errors/app-error.js';
import { sendSuccess } from '../../common/http/api-response.js';
import { getPrincipal, requireAuth } from '../../common/middleware/authenticate.js';
import { requireCsrf, requireRoles } from '../../common/middleware/authorize.js';
import { createRateLimiter } from '../../common/middleware/rate-limit.js';
import { validateRequest } from '../../common/middleware/validate.js';
import {
  getAssistantById,
  getAuthorizedAssistantsForRole,
  toPublicAssistantProfile,
} from './identities/assistant-registry.js';
import type { AssistantId } from './identities/identity.types.js';
import {
  AssistantIdParamSchema,
  KbAskRequestSchema,
  getAllKnowledgeBaseMetas,
  getKnowledgeBaseMeta,
  reindexKnowledgeBases,
} from './knowledge-bases/index.js';
import {
  AVATAR_ASSET_FILENAMES,
  archiveConversationForOwner,
  getAiMonitoringOverview,
  getConversationForOwner,
  getConversationMessages,
  listConversationsForOwner,
  resolveAiModelProvider,
  runChatOrchestrator,
  streamChatOrchestrator,
} from './orchestrator/index.js';

const chatbotsReadRateLimiter = createRateLimiter({
  name: 'chatbots-read',
  windowMs: 60_000,
  limit: 180,
  message: {
    success: false,
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many chatbot requests. Please wait a moment and try again.',
    },
  },
  keyGenerator: (req, res) => {
    const principal = getPrincipal(res);
    if (principal) return `u:${principal.tenantId}:${principal.userId}`;
    return `ip:${req.socket.remoteAddress ?? req.ip ?? 'unknown'}`;
  },
});

const chatbotsAskRateLimiter = createRateLimiter({
  name: 'chatbots-ask',
  windowMs: 60_000,
  limit: 60,
  message: {
    success: false,
    error: {
      code: 'RATE_LIMITED',
      message: 'You are sending messages too quickly. Please wait a few seconds and retry.',
    },
  },
  keyGenerator: (req, res) => {
    const principal = getPrincipal(res);
    const botId = typeof req.params?.assistantId === 'string' ? req.params.assistantId : 'global';
    if (principal) return `u:${principal.tenantId}:${principal.userId}:${botId}`;
    return `ip:${req.socket.remoteAddress ?? req.ip ?? 'unknown'}:${botId}`;
  },
});

const ConversationParamSchema = AssistantIdParamSchema.extend({
  conversationId: z.string().uuid('Invalid conversation identifier.'),
});

function assertAssistantAccess(
  role: NonNullable<ReturnType<typeof getPrincipal>>['role'],
  assistantId: AssistantId
) {
  const assistant = getAssistantById(assistantId);
  if (!assistant) {
    throw Errors.notFound(`Unknown assistant identifier: ${assistantId}`);
  }
  if (!assistant.allowedRoles.includes(role)) {
    throw Errors.forbidden(
      `Cross-dashboard access denied. Role ${role} is not authorized to access ${assistant.name}.`
    );
  }
  return assistant;
}

export const chatbotsRouter = Router();

chatbotsRouter.use(
  requireAuth,
  requireRoles('PATIENT', 'DISPATCHER', 'AMBULANCE_CREW', 'HOSPITAL', 'CLINICIAN', 'ADMIN'),
  chatbotsReadRateLimiter
);

/**
 * GET /api/v1/chatbots/me
 * Returns ONLY the caller's authorized assistant public profile (zero system prompt),
 * KB metadata, active provider health, and future avatar/voice readiness contracts.
 */
chatbotsRouter.get('/me', (_req, res) => {
  const principal = getPrincipal(res)!;
  const authorized = getAuthorizedAssistantsForRole(principal.role);
  const assistant = authorized[0] ?? null;
  if (!assistant) {
    throw Errors.forbidden('No dashboard assistant is authorized for your role.');
  }
  const kbMeta = getKnowledgeBaseMeta(assistant.assistantId);
  const provider = resolveAiModelProvider(env).healthCheck();
  sendSuccess(res, 200, {
    assistant: {
      ...toPublicAssistantProfile(assistant),
      avatarAssetName: AVATAR_ASSET_FILENAMES[assistant.assistantId],
    },
    knowledgeBase: {
      knowledgeBaseId: kbMeta.knowledgeBaseId,
      datasetVersion: kbMeta.datasetVersion,
      checksumShort: kbMeta.checksumShort,
      recordCount: kbMeta.recordCount,
      categories: kbMeta.categories,
      difficultyCounts: kbMeta.difficultyCounts,
      loadedAt: kbMeta.loadedAt,
    },
    provider: {
      providerId: provider.providerId,
      modelId: provider.modelId,
      mode: provider.mode,
      available: provider.available,
      externalModelConfigured: provider.externalModelConfigured,
    },
  });
});

/**
 * GET /api/v1/chatbots/:assistantId/kb/meta
 * Metadata only (never dumps raw JSON datasets). Strictly enforces role ownership or ADMIN.
 */
chatbotsRouter.get(
  '/:assistantId/kb/meta',
  validateRequest({ params: AssistantIdParamSchema }),
  (req, res) => {
    const principal = getPrincipal(res)!;
    const { assistantId } = req.params as { assistantId: AssistantId };
    const assistant = getAssistantById(assistantId);
    if (!assistant) {
      throw Errors.notFound(`Unknown assistant identifier: ${assistantId}`);
    }
    if (principal.role !== 'ADMIN' && !assistant.allowedRoles.includes(principal.role)) {
      throw Errors.forbidden(
        `Role ${principal.role} is not authorized to inspect metadata for ${assistant.name}.`
      );
    }
    const meta = getKnowledgeBaseMeta(assistant.assistantId);
    sendSuccess(res, 200, {
      assistantId: meta.assistantId,
      chatbotName: meta.chatbotName,
      knowledgeBaseId: meta.knowledgeBaseId,
      dashboardLabel: meta.dashboardLabel,
      datasetVersion: meta.datasetVersion,
      checksumShort: meta.checksumShort,
      recordCount: meta.recordCount,
      categories: meta.categories,
      difficultyCounts: meta.difficultyCounts,
      loadedAt: meta.loadedAt,
    });
  }
);

/**
 * POST /api/v1/chatbots/:assistantId/ask
 * Full central AI orchestration turn (non-streaming JSON) with multi-turn memory & safety guards.
 */
chatbotsRouter.post(
  '/:assistantId/ask',
  requireCsrf,
  chatbotsAskRateLimiter,
  validateRequest({ params: AssistantIdParamSchema, body: KbAskRequestSchema }),
  async (req, res) => {
    const principal = getPrincipal(res)!;
    const { assistantId } = req.params as { assistantId: AssistantId };
    const db = await getDatabaseClient();
    const response = await runChatOrchestrator(db, principal, assistantId, req.body);
    sendSuccess(res, 200, response);
  }
);

/**
 * POST /api/v1/chatbots/:assistantId/stream
 * SSE streaming orchestration endpoint (`meta` -> `delta` -> `done` / `error`).
 * Gracefully cancels generation when client disconnects.
 */
chatbotsRouter.post(
  '/:assistantId/stream',
  requireCsrf,
  chatbotsAskRateLimiter,
  validateRequest({ params: AssistantIdParamSchema, body: KbAskRequestSchema }),
  async (req, res) => {
    const principal = getPrincipal(res)!;
    const { assistantId } = req.params as { assistantId: AssistantId };
    assertAssistantAccess(principal.role, assistantId);
    const db = await getDatabaseClient();

    const abortController = new AbortController();
    req.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    const writeEvent = (event: string, data: unknown) => {
      if (res.writableEnded || abortController.signal.aborted) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      let headersFlushed = false;
      for await (const evt of streamChatOrchestrator(
        db,
        principal,
        assistantId,
        req.body,
        abortController.signal
      )) {
        if (!headersFlushed) {
          res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache, no-transform');
          res.setHeader('Connection', 'keep-alive');
          res.setHeader('X-Accel-Buffering', 'no');
          res.flushHeaders();
          headersFlushed = true;
        }
        writeEvent(evt.event, evt.data);
      }
      if (!res.writableEnded) {
        res.end();
      }
    } catch (err) {
      if (err instanceof AppError && !res.headersSent) {
        res.status(err.statusCode).json({
          success: false,
          error: { code: err.code, message: err.message },
        });
        return;
      }
      if (err instanceof AppError) {
        writeEvent('error', { code: err.code, message: err.message });
      } else {
        writeEvent('error', {
          code: 'STREAM_FAILED',
          message: 'Assistant stream was interrupted. Please retry.',
        });
      }
      if (!res.writableEnded) {
        res.end();
      }
    }
  }
);

/**
 * GET /api/v1/chatbots/:assistantId/conversations
 * Lists ONLY the authenticated user's own conversations for THIS specific assistant.
 */
chatbotsRouter.get(
  '/:assistantId/conversations',
  validateRequest({ params: AssistantIdParamSchema }),
  async (req, res) => {
    const principal = getPrincipal(res)!;
    const { assistantId } = req.params as { assistantId: AssistantId };
    assertAssistantAccess(principal.role, assistantId);
    const db = await getDatabaseClient();
    if (!db) {
      sendSuccess(res, 200, { conversations: [] });
      return;
    }
    const conversations = await listConversationsForOwner(db, principal, assistantId, 20);
    sendSuccess(res, 200, { conversations });
  }
);

/**
 * GET /api/v1/chatbots/:assistantId/conversations/:conversationId
 * Strict (tenant_id, user_id, assistant_id) ownership enforced. Returns 404 on cross-user/bot access.
 */
chatbotsRouter.get(
  '/:assistantId/conversations/:conversationId',
  validateRequest({ params: ConversationParamSchema }),
  async (req, res) => {
    const principal = getPrincipal(res)!;
    const { assistantId, conversationId } = req.params as {
      assistantId: AssistantId;
      conversationId: string;
    };
    assertAssistantAccess(principal.role, assistantId);
    const db = await getDatabaseClient();
    if (!db) throw Errors.notFound('Conversation storage unavailable.');

    const conversation = await getConversationForOwner(db, principal, assistantId, conversationId);
    if (!conversation) {
      throw Errors.notFound('Conversation not found.');
    }
    const messages = await getConversationMessages(db, principal, assistantId, conversationId, 50);
    sendSuccess(res, 200, { conversation, messages });
  }
);

/**
 * DELETE /api/v1/chatbots/:assistantId/conversations/:conversationId
 * Archives (soft-deletes) ONLY the caller's own conversation for this assistant.
 */
chatbotsRouter.delete(
  '/:assistantId/conversations/:conversationId',
  requireCsrf,
  validateRequest({ params: ConversationParamSchema }),
  async (req, res) => {
    const principal = getPrincipal(res)!;
    const { assistantId, conversationId } = req.params as {
      assistantId: AssistantId;
      conversationId: string;
    };
    assertAssistantAccess(principal.role, assistantId);
    const db = await getDatabaseClient();
    if (!db) throw Errors.notFound('Conversation storage unavailable.');

    const archived = await archiveConversationForOwner(db, principal, assistantId, conversationId);
    if (!archived) throw Errors.notFound('Conversation not found.');
    sendSuccess(res, 200, { archived: true, conversationId });
  }
);

/**
 * GET /api/v1/chatbots/admin/overview
 * ADMIN-only summary of all six isolated knowledge base versions, counts, and checksums.
 */
chatbotsRouter.get('/admin/overview', requireRoles('ADMIN'), (_req, res) => {
  const metas = getAllKnowledgeBaseMetas().map((m) => ({
    assistantId: m.assistantId,
    chatbotName: m.chatbotName,
    knowledgeBaseId: m.knowledgeBaseId,
    dashboardLabel: m.dashboardLabel,
    datasetVersion: m.datasetVersion,
    checksumShort: m.checksumShort,
    recordCount: m.recordCount,
    difficultyCounts: m.difficultyCounts,
    categoryCount: Object.keys(m.categories).length,
    loadedAt: m.loadedAt,
  }));
  const totalRecords = metas.reduce((sum, m) => sum + m.recordCount, 0);
  sendSuccess(res, 200, {
    knowledgeBaseCount: metas.length,
    totalRecords,
    knowledgeBases: metas,
  });
});

/**
 * GET /api/v1/chatbots/admin/monitoring
 * ADMIN-only redacted AI orchestration health, latency, error counts, and provider posture.
 */
chatbotsRouter.get('/admin/monitoring', requireRoles('ADMIN'), (_req, res) => {
  sendSuccess(res, 200, getAiMonitoringOverview());
});

/**
 * POST /api/v1/chatbots/admin/:assistantId/reindex
 * ADMIN-only controlled reload & re-validation of an updated private KB JSON file.
 */
chatbotsRouter.post(
  '/admin/:assistantId/reindex',
  requireRoles('ADMIN'),
  requireCsrf,
  validateRequest({ params: AssistantIdParamSchema }),
  (req, res) => {
    const { assistantId } = req.params as { assistantId: AssistantId };
    const [updated] = reindexKnowledgeBases(assistantId);
    if (!updated) {
      throw Errors.internal(`Failed to reindex knowledge base for ${assistantId}.`);
    }
    sendSuccess(res, 200, {
      reindexed: true,
      assistantId: updated.assistantId,
      chatbotName: updated.chatbotName,
      datasetVersion: updated.datasetVersion,
      checksumShort: updated.checksumShort,
      recordCount: updated.recordCount,
      loadedAt: updated.loadedAt,
    });
  }
);
