import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../common/errors/app-error.js';
import { sendSuccess } from '../../common/http/api-response.js';
import { getPrincipal, requireAuth } from '../../common/middleware/authenticate.js';
import { requireCsrf, requireRoles } from '../../common/middleware/authorize.js';
import { createRateLimiter } from '../../common/middleware/rate-limit.js';
import { getDatabaseClient, type DatabaseClient } from '../../config/database.js';
import { getEventDistributionHealth } from '../../config/redis-pubsub.js';
import {
  isEventAuthorizedForRecipient,
  type DomainEventEnvelope,
  type DomainEventRecipient,
} from './domain-events.types.js';
import {
  computeSafeReplayCursor,
  domainEventBus,
  domainOutboxRelay,
  getMissedDomainEvents,
  getOutboxHealthMetrics,
  listDeadLetterDomainEventsPage,
  MAX_WORKSPACE_SSE_CONNECTIONS,
  replayDeadLetterDomainEventDetailed,
} from './domain-outbox.service.js';
import { eventHealthRegistry } from './event-health-registry.service.js';
import {
  getBrowserAckHealthMetrics,
  recordBrowserEventAck,
} from './event-ack.service.js';
import { lifecycleSweepScheduler } from './lifecycle-sweep.scheduler.js';

const browserAckRateLimiter = createRateLimiter({
  name: 'events-browser-ack',
  windowMs: 60_000,
  limit: 300,
});

const BrowserAckBodySchema = z.object({
  eventId: z.string().uuid(),
  consumerId: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9._:-]{4,96}$/, 'Invalid consumerId format.'),
  status: z.enum(['PROCESSED', 'FAILED', 'RETRY_REQUIRED']),
  failureCategory: z
    .enum(['HANDLER_ERROR', 'NETWORK_ERROR', 'TIMEOUT', 'INVALID_PAYLOAD', 'UNKNOWN'])
    .optional()
    .nullable(),
  workspaceType: z
    .enum(['PATIENT', 'DISPATCHER', 'AMBULANCE', 'HOSPITAL', 'CLINICIAN', 'ADMIN'])
    .optional(),
}).strict();

const dlqReplayRateLimiter = createRateLimiter({
  name: 'events-dlq-replay',
  windowMs: 60_000,
  limit: 20,
});

const DeadLetterQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  offset: z.coerce.number().int().min(0).max(10_000).optional().default(0),
  eventType: z.string().trim().min(1).max(120).optional(),
  channelScope: z.enum(['TENANT', 'ROLE', 'ORG', 'USER', 'MISSION']).optional(),
  errorCategory: z
    .enum(['REDIS_ERROR', 'TIMEOUT', 'CONNECTION_ERROR', 'PAYLOAD_ERROR', 'UNKNOWN'])
    .optional(),
  dateFrom: z.string().datetime({ offset: true }).optional(),
  dateTo: z.string().datetime({ offset: true }).optional(),
});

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

async function resolveAuthorizedMissionIds(
  db: DatabaseClient,
  tenantId: string,
  userId: string,
  role: string,
  orgIds: readonly string[]
): Promise<Set<string>> {
  if (role === 'ADMIN' || role === 'DISPATCHER') {
    return new Set(); // Authorized at tenant scope directly.
  }

  if (role === 'PATIENT') {
    const res = await db.query<{ id: string }>(
      `SELECT DISTINCT cm.id
       FROM care_missions cm
       LEFT JOIN emergency_requests er ON er.id = cm.emergency_request_id
       LEFT JOIN patient_profiles pp ON pp.id = cm.patient_profile_id
       LEFT JOIN mission_participants mp ON mp.care_mission_id = cm.id AND mp.user_id = $2
       WHERE cm.tenant_id = $1
         AND (er.requester_user_id = $2 OR pp.user_id = $2 OR mp.user_id = $2)`,
      [tenantId, userId]
    );
    return new Set(res.rows.map((r) => r.id));
  }

  if (role === 'AMBULANCE_CREW') {
    const crewRes = await db.query<{ id: string }>(
      `SELECT DISTINCT cm.id
       FROM care_missions cm
       LEFT JOIN ambulance_assignments aa ON aa.care_mission_id = cm.id
       LEFT JOIN ambulance_crews ac ON ac.ambulance_id = aa.ambulance_id AND ac.is_active = TRUE
       LEFT JOIN crew_members m ON m.crew_id = ac.id AND m.user_id = $2 AND m.status = 'ACTIVE'
       LEFT JOIN mission_participants mp ON mp.care_mission_id = cm.id AND mp.user_id = $2
       WHERE cm.tenant_id = $1
         AND (m.user_id IS NOT NULL OR mp.user_id IS NOT NULL)`,
      [tenantId, userId]
    );
    return new Set(crewRes.rows.map((r) => r.id));
  }

  const res = await db.query<{ id: string }>(
    `SELECT DISTINCT cm.id
     FROM care_missions cm
     LEFT JOIN mission_participants mp ON mp.care_mission_id = cm.id
     LEFT JOIN referral_requests rr ON rr.care_mission_id = cm.id
     LEFT JOIN hospitals rh ON rh.id = rr.receiving_hospital_id
     WHERE cm.tenant_id = $1
       AND (
         mp.user_id = $2
         OR (cardinality($3::uuid[]) > 0 AND (
           mp.organization_id = ANY($3::uuid[])
           OR rr.sending_organization_id = ANY($3::uuid[])
           OR rh.organization_id = ANY($3::uuid[])
         ))
       )`,
    [tenantId, userId, orgIds]
  );
  return new Set(res.rows.map((r) => r.id));
}

export const eventsRouter = Router();
eventsRouter.use(requireAuth);

// GET /api/v1/events/health — ADMIN-only real-time relay, stream & honest delivery observability stats
eventsRouter.get('/health', requireRoles('ADMIN'), async (_req, res) => {
  const db = await getDatabaseClient();
  const principal = getPrincipal(res)!;
  const eventDistribution = getEventDistributionHealth();
  const outbox = db
    ? await getOutboxHealthMetrics(db, principal.tenantId, {
        redisConfigured: eventDistribution.redisConfigured,
        publisherConnected: eventDistribution.publisherConnected,
        subscriberConnected: eventDistribution.subscriberConnected,
      })
    : {
        pendingCount: null,
        publishedCount: null,
        inFlightClaimedCount: null,
        expiredClaimCount: null,
        failedAttemptsCount: null,
        deadLetterCount: null,
        oldestUnpublishedAgeSeconds: null,
        lastSuccessfulPublishAt: null,
        lastFailedPublishAt: null,
        collectedAt: new Date().toISOString(),
        dataSourceStatus: 'UNAVAILABLE' as const,
        retryDistribution: { attempts0: null, attempts1to4: null, deadLetter5Plus: null },
        replayRequestsTotal: 0,
        resyncRequiredTotal: 0,
        overallStatus: 'DB_UNAVAILABLE' as const,
        clientProcessingAckSupported: false as const,
        externalAlertingSupported: false as const,
      };
  const [distributed, browserAcks] = await Promise.all([
    eventHealthRegistry.getDistributedHealth(db, principal.tenantId),
    getBrowserAckHealthMetrics(db, principal.tenantId),
  ]);
  const outboxWithAckCap = {
    ...outbox,
    clientProcessingAckSupported: browserAcks.dataSourceStatus === 'AVAILABLE',
  };
  sendSuccess(res, 200, {
    instanceId: distributed.instanceId,
    staleThresholdSeconds: distributed.staleThresholdSeconds,
    bus: domainEventBus.getStats(),
    relay: domainOutboxRelay.getHealth(),
    lifecycleSweep: lifecycleSweepScheduler.getHealth(),
    eventDistribution,
    outbox: outboxWithAckCap,
    browserAcks,
    globalMetrics: distributed.globalMetrics,
    instances: distributed.instances,
    dataQuality: distributed.dataQuality,
  });
});

// POST /api/v1/events/acks — C3 durable browser event-processing acknowledgement
// Security: authenticated, CSRF-protected, rate-limited, tenant- & recipient-authorized.
// Note: A browser processing ACK NEVER mutates clinical workflow state.
eventsRouter.post('/acks', requireCsrf, browserAckRateLimiter, async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const parsed = BrowserAckBodySchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Invalid browser event acknowledgement payload.',
      details: parsed.error.issues,
    });
  }

  const orgIds = Array.from(
    new Set(
      principal.memberships
        .map((m) => m.organizationId)
        .filter((id): id is string => Boolean(id))
    )
  );
  const authorizedMissionIds = await resolveAuthorizedMissionIds(
    db,
    principal.tenantId,
    principal.userId,
    principal.role,
    orgIds
  );

  const recipient: DomainEventRecipient = {
    tenantId: principal.tenantId,
    userId: principal.userId,
    role: principal.role,
    organizationIds: orgIds,
    authorizedMissionIds,
  };

  const resolvedWorkspace = parsed.data.workspaceType ?? principal.workspaceType;
  if (
    parsed.data.workspaceType &&
    parsed.data.workspaceType !== principal.workspaceType &&
    !principal.memberships.some((m) => m.workspaceType === parsed.data.workspaceType)
  ) {
    throw new AppError({
      statusCode: 403,
      code: 'FORBIDDEN',
      message: 'You are not authorized to acknowledge events for that workspace.',
    });
  }

  const outcome = await recordBrowserEventAck(db, recipient, {
    eventId: parsed.data.eventId,
    consumerId: parsed.data.consumerId,
    workspaceType: resolvedWorkspace,
    status: parsed.data.status,
    failureCategory: parsed.data.failureCategory ?? null,
  });

  if (outcome.status === 'NOT_FOUND') {
    throw new AppError({
      statusCode: 404,
      code: 'NOT_FOUND',
      message: 'Event not found in your authorized tenant scope.',
    });
  }
  if (outcome.status === 'FORBIDDEN') {
    throw new AppError({
      statusCode: 403,
      code: 'FORBIDDEN',
      message: 'You are not authorized to acknowledge this event.',
    });
  }

  sendSuccess(res, 200, {
    eventId: outcome.eventId,
    consumerId: outcome.consumerId,
    ackState: outcome.ackState,
    attemptCount: outcome.attemptCount,
    duplicateCount: outcome.duplicateCount,
    duplicate: outcome.duplicate,
    outcome: outcome.status,
    clinicalCompletionEquivalence: false,
  });
});

// GET /api/v1/events/dead-letter — ADMIN-only bounded, tenant-scoped view of terminal failed outbox events
eventsRouter.get('/dead-letter', requireRoles('ADMIN'), async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const parsed = DeadLetterQuerySchema.safeParse({
    limit: req.query['limit'],
    offset: req.query['offset'],
    eventType: req.query['eventType'] || undefined,
    channelScope: req.query['channelScope'] || undefined,
    errorCategory: req.query['errorCategory'] || undefined,
    dateFrom: req.query['dateFrom'] || undefined,
    dateTo: req.query['dateTo'] || undefined,
  });
  if (!parsed.success) {
    throw new AppError({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Invalid dead-letter query parameters.',
      details: parsed.error.issues,
    });
  }
  if (
    parsed.data.dateFrom &&
    parsed.data.dateTo &&
    new Date(parsed.data.dateFrom).getTime() > new Date(parsed.data.dateTo).getTime()
  ) {
    throw new AppError({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'dateFrom must be earlier than or equal to dateTo.',
    });
  }

  const page = await listDeadLetterDomainEventsPage(db, principal.tenantId, parsed.data);
  sendSuccess(res, 200, {
    events: page.events,
    count: page.events.length,
    totalCount: page.totalCount,
    limit: page.limit,
    offset: page.offset,
    hasMore: page.hasMore,
  });
});

// POST /api/v1/events/dead-letter/:sequenceId/replay — ADMIN-only safe manual replay trigger
eventsRouter.post(
  '/dead-letter/:sequenceId/replay',
  requireRoles('ADMIN'),
  requireCsrf,
  dlqReplayRateLimiter,
  async (req, res) => {
    const db = await requireDb();
    const principal = getPrincipal(res)!;
    const sequenceId = String(req.params['sequenceId'] ?? '');
    if (!/^\d+$/.test(sequenceId)) {
      throw new AppError({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Invalid outbox sequenceId.',
      });
    }
    const requestId =
      typeof res.locals['requestId'] === 'string' ? res.locals['requestId'] : null;
    const outcome = await replayDeadLetterDomainEventDetailed(db, principal.tenantId, sequenceId, {
      userId: principal.userId,
      role: principal.role,
      organizationId: principal.organizationId ?? null,
      requestId,
    });
    if (outcome === 'NOT_FOUND') {
      throw new AppError({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Dead-letter event not found in your authorized tenant scope.',
      });
    }
    if (outcome === 'ALREADY_PUBLISHED') {
      throw new AppError({
        statusCode: 409,
        code: 'EVENT_ALREADY_PUBLISHED',
        message: 'Event has already been published and cannot be replayed.',
      });
    }
    if (outcome === 'ALREADY_CLAIMED') {
      throw new AppError({
        statusCode: 409,
        code: 'EVENT_CURRENTLY_CLAIMED',
        message: 'Event is currently claimed by a relay worker. Retry after the lease expires.',
      });
    }
    if (outcome === 'NOT_ELIGIBLE') {
      throw new AppError({
        statusCode: 409,
        code: 'EVENT_NOT_ELIGIBLE',
        message: 'Event has already been requeued or has not exhausted its retry budget.',
      });
    }
    sendSuccess(res, 200, {
      sequenceId,
      status: 'REQUEUED',
      deliveryGuaranteed: false,
      requestId,
    });
  }
);

// GET /api/v1/events/stream — Single multiplexed role- and tenant-scoped SSE stream per tab
// Supports Last-Event-ID header (or ?lastEventId= query fallback) for deterministic reconnect replay.
eventsRouter.get('/stream', async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;

  if (domainEventBus.getActiveStreamCount() >= MAX_WORKSPACE_SSE_CONNECTIONS) {
    throw new AppError({
      statusCode: 503,
      code: 'SSE_CAPACITY_REACHED',
      message: 'Workspace live stream capacity reached. Please use polling fallback.',
    });
  }

  const orgIds = Array.from(
    new Set(
      principal.memberships
        .map((m) => m.organizationId)
        .filter((id): id is string => Boolean(id))
    )
  );
  const authorizedMissionIds = await resolveAuthorizedMissionIds(
    db,
    principal.tenantId,
    principal.userId,
    principal.role,
    orgIds
  );

  const recipient: DomainEventRecipient = {
    tenantId: principal.tenantId,
    userId: principal.userId,
    role: principal.role,
    organizationIds: orgIds,
    authorizedMissionIds,
  };

  const rawLastEventId =
    (typeof req.headers['last-event-id'] === 'string' && req.headers['last-event-id'].trim()) ||
    (typeof req.query['lastEventId'] === 'string' && req.query['lastEventId'].trim()) ||
    '';

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  const seenEventIds = new Set<string>();
  const MAX_STREAM_SEEN = 500;

  const writeEvent = (event: DomainEventEnvelope, cursorOverride?: string) => {
    if (res.writableEnded) return;
    if (seenEventIds.has(event.eventId)) return;
    if (seenEventIds.size >= MAX_STREAM_SEEN) {
      const oldest = seenEventIds.values().next().value;
      if (oldest !== undefined) seenEventIds.delete(oldest);
    }
    seenEventIds.add(event.eventId);
    const frameId = cursorOverride ?? event.sequenceId;
    res.write(
      `id: ${frameId}\nevent: domain_event\ndata: ${JSON.stringify(event)}\n\n`
    );
  };

  // Subscribe BEFORE querying missed events so nothing published during the replay
  // query window can slip through the gap; buffer live frames until replay flushes.
  let buffering = true;
  let lastSafeCursor = '0';
  let liveChain: Promise<void> = Promise.resolve();
  const liveBuffer: DomainEventEnvelope[] = [];

  const enqueueLiveEvent = (event: DomainEventEnvelope) => {
    liveChain = liveChain
      .then(async () => {
        if (cleaned || res.writableEnded) return;
        let frameCursor = lastSafeCursor;
        try {
          const fresh = await computeSafeReplayCursor(db, principal.tenantId);
          // Never emit a frame id beyond the MVCC safe watermark (protects open earlier txs).
          if (/^\d+$/.test(fresh.safeCursor)) {
            lastSafeCursor = fresh.safeCursor;
            frameCursor =
              /^\d+$/.test(event.sequenceId) &&
              BigInt(event.sequenceId) <= BigInt(fresh.safeCursor)
                ? event.sequenceId
                : fresh.safeCursor;
          }
        } catch {
          // Conservative fallback: keep previous safeCursor instead of jumping ahead.
          frameCursor = lastSafeCursor;
        }
        writeEvent(event, frameCursor);
      })
      .catch(() => {
        // Never allow an unhandled rejection on a disconnecting stream.
      });
  };

  const unsubscribe = domainEventBus.subscribe((event) => {
    if (!isEventAuthorizedForRecipient(event, recipient)) return;
    if (buffering) {
      if (liveBuffer.length < MAX_STREAM_SEEN) {
        liveBuffer.push(event);
      }
      return;
    }
    enqueueLiveEvent(event);
  });

  // Send initial connected frame with commit-safe MVCC watermark cursor
  const initialCursors = await computeSafeReplayCursor(db, principal.tenantId);
  lastSafeCursor = initialCursors.safeCursor;
  if (!res.writableEnded) {
    res.write(
      `event: connected\ndata: ${JSON.stringify({
        cursor: initialCursors.safeCursor,
        latestSequenceId: initialCursors.latestSequenceId,
        role: principal.role,
        serverTime: new Date().toISOString(),
      })}\n\n`
    );
  }

  // Catch up missed events if client supplied Last-Event-ID
  if (rawLastEventId) {
    const replay = await getMissedDomainEvents(db, recipient, rawLastEventId);
    lastSafeCursor = replay.safeCursor;
    if (replay.resyncRequired && !res.writableEnded) {
      res.write(
        `event: resync_required\ndata: ${JSON.stringify({
          latestSequenceId: replay.safeCursor,
          rawLatestSequenceId: replay.latestSequenceId,
          reason: 'REPLAY_WINDOW_EXCEEDED',
        })}\n\n`
      );
    } else {
      for (const ev of replay.events) {
        writeEvent(ev, replay.safeCursor);
      }
      if (!res.writableEnded) {
        res.write(
          `event: replay_cursor\ndata: ${JSON.stringify({
            safeCursor: replay.safeCursor,
            latestSequenceId: replay.latestSequenceId,
          })}\n\n`
        );
      }
    }
  }

  // Flush any live events captured while replay ran (deduplicated via seenEventIds)
  buffering = false;
  for (const buffered of liveBuffer) {
    writeEvent(buffered, lastSafeCursor);
  }
  liveBuffer.length = 0;

  const keepAlive = setInterval(() => {
    if (!res.writableEnded) {
      res.write(': heartbeat\n\n');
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
  unregisterCloser = domainEventBus.registerStreamCloser(cleanup);

  req.on('close', cleanup);
  res.on('close', cleanup);
});
