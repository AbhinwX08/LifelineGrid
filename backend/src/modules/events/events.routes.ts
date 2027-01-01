import { Router } from 'express';
import { AppError } from '../../common/errors/app-error.js';
import { sendSuccess } from '../../common/http/api-response.js';
import { getPrincipal, requireAuth } from '../../common/middleware/authenticate.js';
import { requireCsrf, requireRoles } from '../../common/middleware/authorize.js';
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
  listDeadLetterDomainEvents,
  MAX_WORKSPACE_SSE_CONNECTIONS,
  replayDeadLetterDomainEvent,
} from './domain-outbox.service.js';
import { lifecycleSweepScheduler } from './lifecycle-sweep.scheduler.js';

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

// GET /api/v1/events/health — Real-time relay, stream & honest delivery observability stats
eventsRouter.get('/health', async (_req, res) => {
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
        pendingCount: 0,
        inFlightClaimedCount: 0,
        expiredClaimCount: 0,
        deadLetterCount: 0,
        oldestUnpublishedAgeSeconds: null,
        lastSuccessfulPublishAt: null,
        retryDistribution: { attempts0: 0, attempts1to4: 0, deadLetter5Plus: 0 },
        replayRequestsTotal: 0,
        resyncRequiredTotal: 0,
        overallStatus: eventDistribution.redisConfigured && !eventDistribution.publisherConnected
          ? ('REDIS_UNAVAILABLE' as const)
          : ('HEALTHY' as const),
        clientProcessingAckSupported: false as const,
        externalAlertingSupported: false as const,
      };
  sendSuccess(res, 200, {
    bus: domainEventBus.getStats(),
    relay: domainOutboxRelay.getHealth(),
    lifecycleSweep: lifecycleSweepScheduler.getHealth(),
    eventDistribution,
    outbox,
  });
});

// GET /api/v1/events/dead-letter — ADMIN-only view of terminal failed outbox events
eventsRouter.get('/dead-letter', requireRoles('ADMIN'), async (req, res) => {
  const db = await requireDb();
  const principal = getPrincipal(res)!;
  const limitRaw = Number(req.query['limit'] ?? 50);
  const events = await listDeadLetterDomainEvents(
    db,
    principal.tenantId,
    Number.isFinite(limitRaw) ? limitRaw : 50
  );
  sendSuccess(res, 200, { events, count: events.length });
});

// POST /api/v1/events/dead-letter/:sequenceId/replay — ADMIN-only safe manual replay trigger
eventsRouter.post(
  '/dead-letter/:sequenceId/replay',
  requireRoles('ADMIN'),
  requireCsrf,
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
    const ok = await replayDeadLetterDomainEvent(db, principal.tenantId, sequenceId, {
      userId: principal.userId,
      role: principal.role,
      organizationId: principal.organizationId ?? null,
    });
    if (!ok) {
      throw new AppError({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Dead-letter event not found or already published/requeued.',
      });
    }
    sendSuccess(res, 200, { sequenceId, status: 'REQUEUED' });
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
  const liveBuffer: DomainEventEnvelope[] = [];
  const unsubscribe = domainEventBus.subscribe((event) => {
    if (!isEventAuthorizedForRecipient(event, recipient)) return;
    if (buffering) {
      if (liveBuffer.length < MAX_STREAM_SEEN) {
        liveBuffer.push(event);
      }
      return;
    }
    writeEvent(event);
  });

  // Send initial connected frame with commit-safe MVCC watermark cursor
  const initialCursors = await computeSafeReplayCursor(db, principal.tenantId);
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
    writeEvent(buffered, initialCursors.safeCursor);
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
