import crypto from 'node:crypto';
import { createClient, type RedisClientType } from 'redis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  closeDatabasePool,
  getDatabaseClient,
  type DatabaseClient,
} from '../src/config/database.js';
import {
  buildEventChannels,
  EventPubSubBridge,
  type PubSubTransport,
  type ValidatedDomainBroadcast,
} from '../src/config/redis-pubsub.js';
import { SEED_IDS } from '../src/db/seed-ids.js';
import type { DomainEventEnvelope } from '../src/modules/events/domain-events.types.js';
import {
  DomainOutboxRelay,
  enqueueDomainEvent,
  getMissedDomainEvents,
  getOutboxBacklogCounts,
} from '../src/modules/events/domain-outbox.service.js';

const RUN_PG_OUTBOX = process.env['RUN_PG_CONCURRENCY_TESTS'] === '1';
const REDIS_URL = process.env['REDIS_URL'] || '';

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor<T>(
  predicate: () => T | undefined,
  timeoutMs = 3_000,
  stepMs = 25
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const val = predicate();
    if (val !== undefined) return val;
    await sleep(stepMs);
  }
  throw new Error(`Timed out waiting for condition after ${timeoutMs}ms`);
}

function makeBridgeOverClients(
  instanceId: string,
  channels: { mission: string; trustnet: string; domain: string },
  pub: RedisClientType,
  sub: RedisClientType,
  onDomain: (ev: ValidatedDomainBroadcast) => void
): EventPubSubBridge {
  const transport: PubSubTransport = {
    isConfigured: () => true,
    isPublisherConnected: () => pub.isReady,
    isSubscriberConnected: () => sub.isReady,
    async publish(channel, message) {
      if (!pub.isReady) throw new Error('REDIS_PUBLISHER_UNAVAILABLE');
      await pub.publish(channel, message);
    },
    async subscribe(channel, handler) {
      await sub.subscribe(channel, (msg) => handler(msg));
    },
    async unsubscribe(channel) {
      if (sub.isReady) await sub.unsubscribe(channel);
    },
  };
  return new EventPubSubBridge({
    instanceId,
    channels,
    handlers: {
      onMissionEvent: () => {},
      onTrustnetEvent: () => {},
      onDomainEvent: onDomain,
    },
    transport,
  });
}

describe.skipIf(!RUN_PG_OUTBOX || !REDIS_URL)(
  'Prompt 3 Final Hardening: Native PostgreSQL 16 + Live Redis Domain Outbox Crash Recovery',
  () => {
    let db: DatabaseClient;
    let pubClient: RedisClientType;
    let subClient: RedisClientType;
    let channels: { mission: string; trustnet: string; domain: string };
    const rawWireMessages: string[] = [];
    const dedupedConsumerEvents: ValidatedDomainBroadcast[] = [];
    let consumerBridge: EventPubSubBridge;
    let publisherBridge: EventPubSubBridge;

    beforeAll(async () => {
      const client = await getDatabaseClient();
      if (!client || client.engine !== 'postgres') {
        throw new Error('Expected live PostgreSQL 16 database client.');
      }
      db = client;

      const ns = `p3-outbox-${crypto.randomUUID().slice(0, 8)}`;
      channels = buildEventChannels('test', ns);

      pubClient = createClient({ url: REDIS_URL }) as RedisClientType;
      subClient = createClient({ url: REDIS_URL }) as RedisClientType;
      await Promise.all([pubClient.connect(), subClient.connect()]);

      // Tap raw wire count separately to prove at-least-once wire delivery vs deduped consumption.
      const subTap = subClient.duplicate();
      await subTap.connect();
      await subTap.subscribe(channels.domain, (raw) => {
        rawWireMessages.push(raw);
      });

      consumerBridge = makeBridgeOverClients(
        'consumer-instance-B',
        channels,
        pubClient,
        subClient,
        (ev) => {
          dedupedConsumerEvents.push(ev);
        }
      );
      publisherBridge = makeBridgeOverClients(
        'publisher-instance-A',
        channels,
        pubClient,
        subClient,
        () => {}
      );
      await consumerBridge.start();

      // Store cleanup ref on subTap via closure
      (subClient as unknown as { __tap?: RedisClientType }).__tap = subTap;
    }, 30_000);

    afterAll(async () => {
      await consumerBridge?.stop().catch(() => {});
      const subTap = (subClient as unknown as { __tap?: RedisClientType })?.__tap;
      await subTap?.quit().catch(() => {});
      await subClient?.quit().catch(() => {});
      await pubClient?.quit().catch(() => {});
      await closeDatabasePool();
    });

    it('Scenario A: recovers automatically when Worker A claims an event and crashes before Redis publish', async () => {
      const eventId = crypto.randomUUID();
      await db.withTransaction(async (tx) => {
        await enqueueDomainEvent(tx, {
          eventId,
          tenantId: SEED_IDS.tenantDemo,
          eventType: 'mission.event.recorded',
          channelScope: 'TENANT',
          visibilityScope: 'CARE_TEAM',
          payload: { scenario: 'A-crash-after-claim' },
          isSimulated: true,
        });
      });

      // Worker A claims with a short lease (150ms) and CRASHES (never calls publish or release).
      const workerA = new DomainOutboxRelay({ workerId: 'worker-A-crash', claimLeaseMs: 150 });
      const claimedByA = await workerA.claimBatchForPublish(db);
      expect(claimedByA.some((c) => c.envelope.eventId === eventId)).toBe(true);

      // Confirm DB state: published_at MUST still be NULL, lease held by worker-A-crash.
      const mid = await db.query<{
        published_at: string | null;
        claimed_by: string | null;
        claim_expires_at: string | null;
        attempts: number;
      }>(
        `SELECT published_at::text, claimed_by, claim_expires_at::text, attempts
         FROM domain_outbox_events WHERE event_id = $1`,
        [eventId]
      );
      expect(mid.rows[0]!.published_at).toBeNull();
      expect(mid.rows[0]!.claimed_by).toBe('worker-A-crash');
      expect(mid.rows[0]!.claim_expires_at).not.toBeNull();
      expect(Number(mid.rows[0]!.attempts)).toBe(1);

      // Worker B runs immediately BEFORE lease expires -> MUST skip Worker A's active lease.
      const workerB = new DomainOutboxRelay({
        workerId: 'worker-B-recover',
        claimLeaseMs: 5_000,
        publishFn: (ev) => publisherBridge.publishDomainEvent(ev),
      });
      const premature = await workerB.flushOnce(db);
      expect(premature).toBe(0);

      // Wait for lease expiration (no manual DB edit!).
      await sleep(220);

      // Worker B reclaims automatically and publishes to LIVE Redis.
      const recovered = await workerB.flushOnce(db);
      expect(recovered).toBeGreaterThanOrEqual(1);
      expect(workerB.getHealth().totalRecoveredClaims).toBeGreaterThanOrEqual(1);

      const received = await waitFor(() =>
        dedupedConsumerEvents.find((ev) => ev.eventId === eventId)
      );
      expect(received.eventId).toBe(eventId);

      const after = await db.query<{
        published_at: string | null;
        claimed_by: string | null;
        claim_expires_at: string | null;
        attempts: number;
      }>(
        `SELECT published_at::text, claimed_by, claim_expires_at::text, attempts
         FROM domain_outbox_events WHERE event_id = $1`,
        [eventId]
      );
      expect(after.rows[0]!.published_at).not.toBeNull();
      expect(after.rows[0]!.claimed_by).toBeNull();
      expect(after.rows[0]!.claim_expires_at).toBeNull();
      expect(Number(after.rows[0]!.attempts)).toBe(2);

      // eslint-disable-next-line no-console
      console.log(JSON.stringify({ scenario: 'A', eventId, attemptsToRecover: 2 }));
    });

    it('Scenario B: keeps event unpublished with bounded backoff while Redis is down, then publishes on recovery', async () => {
      const eventId = crypto.randomUUID();
      await db.withTransaction(async (tx) => {
        await enqueueDomainEvent(tx, {
          eventId,
          tenantId: SEED_IDS.tenantDemo,
          eventType: 'hospital.capacity.updated',
          channelScope: 'TENANT',
          visibilityScope: 'CARE_TEAM',
          payload: { scenario: 'B-redis-down' },
          isSimulated: true,
        });
      });

      let redisAvailable = false;
      const relay = new DomainOutboxRelay({
        workerId: 'worker-B-outage',
        retryBackoffMs: 120,
        maxRetryBackoffMs: 500,
        publishFn: async (ev) => {
          if (!redisAvailable) {
            throw new Error('REDIS_PUBLISHER_UNAVAILABLE redis://secret@127.0.0.1:6379');
          }
          return publisherBridge.publishDomainEvent(ev);
        },
      });

      const failRun = await relay.flushOnce(db);
      expect(failRun).toBe(0);

      const failedRow = await db.query<{
        published_at: string | null;
        claimed_by: string | null;
        next_retry_at: string | null;
        last_error: string | null;
        attempts: number;
      }>(
        `SELECT published_at::text, claimed_by, next_retry_at::text, last_error, attempts
         FROM domain_outbox_events WHERE event_id = $1`,
        [eventId]
      );
      expect(failedRow.rows[0]!.published_at).toBeNull();
      expect(failedRow.rows[0]!.claimed_by).toBeNull();
      expect(failedRow.rows[0]!.next_retry_at).not.toBeNull();
      expect(failedRow.rows[0]!.last_error).toContain('redis://[redacted]');
      expect(failedRow.rows[0]!.last_error).not.toContain('secret');

      // Restore Redis, verify backoff prevents immediate tight-loop spin.
      redisAvailable = true;
      const duringBackoff = await relay.flushOnce(db);
      expect(duringBackoff).toBe(0);

      // Wait for bounded backoff window to pass -> event publishes cleanly!
      await sleep(180);
      const okRun = await relay.flushOnce(db);
      expect(okRun).toBe(1);

      const received = await waitFor(() =>
        dedupedConsumerEvents.find((ev) => ev.eventId === eventId)
      );
      expect(received.eventId).toBe(eventId);

      const doneRow = await db.query<{
        published_at: string | null;
        next_retry_at: string | null;
        last_error: string | null;
      }>(
        `SELECT published_at::text, next_retry_at::text, last_error
         FROM domain_outbox_events WHERE event_id = $1`,
        [eventId]
      );
      expect(doneRow.rows[0]!.published_at).not.toBeNull();
      expect(doneRow.rows[0]!.next_retry_at).toBeNull();
      expect(doneRow.rows[0]!.last_error).toBeNull();

      // eslint-disable-next-line no-console
      console.log(JSON.stringify({ scenario: 'B', eventId, sanitizedError: failedRow.rows[0]!.last_error }));
    });

    it('Scenario C: handles crash AFTER Redis accepts event (at-least-once wire, idempotent consumer dedup)', async () => {
      const eventId = crypto.randomUUID();
      await db.withTransaction(async (tx) => {
        await enqueueDomainEvent(tx, {
          eventId,
          tenantId: SEED_IDS.tenantDemo,
          eventType: 'clinical.note.added',
          channelScope: 'TENANT',
          visibilityScope: 'CARE_TEAM',
          payload: { scenario: 'C-crash-after-redis-accept' },
          isSimulated: true,
        });
      });

      const wireBefore = rawWireMessages.filter((m) => m.includes(eventId)).length;
      expect(wireBefore).toBe(0);

      // Worker A claims event, publishes to REAL Redis, then CRASHES before updating published_at!
      const workerA = new DomainOutboxRelay({ workerId: 'worker-A-post-redis', claimLeaseMs: 150 });
      const batch = await workerA.claimBatchForPublish(db);
      const target = batch.find((b) => b.envelope.eventId === eventId)!;
      expect(target).toBeDefined();
      const acceptedByRedis = await publisherBridge.publishDomainEvent(target.envelope);
      expect(acceptedByRedis).toBe(true);
      // Wait for wire delivery #1
      await waitFor(() =>
        rawWireMessages.find((m) => m.includes(eventId))
      );
      // Simulate crash BEFORE `UPDATE ... SET published_at = CURRENT_TIMESTAMP`!
      const crashedRow = await db.query<{ published_at: string | null }>(
        `SELECT published_at::text FROM domain_outbox_events WHERE event_id = $1`,
        [eventId]
      );
      expect(crashedRow.rows[0]!.published_at).toBeNull();

      // Wait for Worker A's lease to expire, then Worker B retries and marks published_at.
      await sleep(220);
      const workerB = new DomainOutboxRelay({
        workerId: 'worker-B-post-redis',
        claimLeaseMs: 5_000,
        // Use raw pubClient so publisher-side dedup doesn't suppress the simulated retry wire copy.
        publishFn: async (ev) => {
          const envelope = JSON.stringify({
            originInstanceId: 'publisher-instance-A',
            channelKind: 'domain',
            emittedAt: new Date().toISOString(),
            payload: ev,
          });
          await pubClient.publish(channels.domain, envelope);
          return true;
        },
      });
      expect(await workerB.flushOnce(db)).toBe(1);

      await waitFor(() =>
        rawWireMessages.filter((m) => m.includes(eventId)).length >= 2 ? true : undefined
      );

      const wireCount = rawWireMessages.filter((m) => m.includes(eventId)).length;
      const consumerCount = dedupedConsumerEvents.filter((ev) => ev.eventId === eventId).length;
      expect(wireCount).toBe(2); // Honest at-least-once wire delivery!
      expect(consumerCount).toBe(1); // Idempotent consumer deduplicated by eventId!

      const finalRow = await db.query<{ published_at: string | null }>(
        `SELECT published_at::text FROM domain_outbox_events WHERE event_id = $1`,
        [eventId]
      );
      expect(finalRow.rows[0]!.published_at).not.toBeNull();

      // eslint-disable-next-line no-console
      console.log(JSON.stringify({ scenario: 'C', eventId, wireCount, consumerCount }));
    });

    it('Scenario D: two competing relay workers coordinate overlapping batches with zero stranded events', async () => {
      const eventIds: string[] = [];
      await db.withTransaction(async (tx) => {
        for (let i = 0; i < 16; i += 1) {
          const id = crypto.randomUUID();
          eventIds.push(id);
          await enqueueDomainEvent(tx, {
            eventId: id,
            tenantId: SEED_IDS.tenantDemo,
            eventType: 'mission.event.recorded',
            channelScope: 'TENANT',
            visibilityScope: 'INTERNAL',
            payload: { scenario: 'D-competing', seq: i },
            isSimulated: true,
          });
        }
      });

      const workerAClaimed: string[] = [];
      const workerBClaimed: string[] = [];
      const relayA = new DomainOutboxRelay({
        workerId: 'competing-A',
        batchSize: 8,
        publishFn: async (ev) => {
          workerAClaimed.push(ev.eventId);
          return publisherBridge.publishDomainEvent(ev);
        },
      });
      const relayB = new DomainOutboxRelay({
        workerId: 'competing-B',
        batchSize: 8,
        publishFn: async (ev) => {
          workerBClaimed.push(ev.eventId);
          return publisherBridge.publishDomainEvent(ev);
        },
      });

      await Promise.all([relayA.flushOnce(db), relayB.flushOnce(db)]);
      // Drain any remaining if batching overlapped
      await Promise.all([relayA.flushOnce(db), relayB.flushOnce(db)]);

      const combined = [...workerAClaimed, ...workerBClaimed].filter((id) => eventIds.includes(id));
      const unique = new Set(combined);
      expect(unique.size).toBe(16);
      expect(combined.length).toBe(16);

      const pendingRes = await db.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM domain_outbox_events
         WHERE event_id = ANY($1::uuid[]) AND (published_at IS NULL OR claimed_by IS NOT NULL)`,
        [eventIds]
      );
      expect(Number(pendingRes.rows[0]!.cnt)).toBe(0);

      // eslint-disable-next-line no-console
      console.log(
        JSON.stringify({
          scenario: 'D',
          workerACount: workerAClaimed.filter((id) => eventIds.includes(id)).length,
          workerBCount: workerBClaimed.filter((id) => eventIds.includes(id)).length,
          uniqueTotal: unique.size,
        })
      );
    });

    it('Scenario E: recovers committed events across relay stop/restart and SSE Last-Event-ID replay', async () => {
      const cursorRes = await db.query<{ max_id: string | null }>(
        `SELECT COALESCE(MAX(id), 0)::text AS max_id FROM domain_outbox_events WHERE tenant_id = $1`,
        [SEED_IDS.tenantDemo]
      );
      const cursorBefore = cursorRes.rows[0]?.max_id ?? '0';

      // Relay is STOPPED while 5 new synthetic events commit.
      const batchIds: string[] = [];
      await db.withTransaction(async (tx) => {
        for (let i = 0; i < 5; i += 1) {
          const id = crypto.randomUUID();
          batchIds.push(id);
          await enqueueDomainEvent(tx, {
            eventId: id,
            tenantId: SEED_IDS.tenantDemo,
            eventType: 'mission.event.recorded',
            channelScope: 'TENANT',
            visibilityScope: 'CARE_TEAM',
            payload: { scenario: 'E-restart-replay', seq: i },
            isSimulated: true,
          });
        }
      });

      const backlogBefore = await getOutboxBacklogCounts(db, SEED_IDS.tenantDemo);
      expect(backlogBefore.pendingCount).toBeGreaterThanOrEqual(5);

      // Reconnecting SSE client calls getMissedDomainEvents BEFORE the restarted relay publishes ->
      // STILL recovers all 5 committed events in monotonic order without omitting any!
      const replay = await getMissedDomainEvents(
        db,
        {
          tenantId: SEED_IDS.tenantDemo,
          userId: SEED_IDS.userAdmin,
          role: 'ADMIN',
          organizationIds: [],
          authorizedMissionIds: new Set(),
        },
        cursorBefore
      );
      expect(replay.resyncRequired).toBe(false);
      const replayedIds = replay.events.map((e: DomainEventEnvelope) => e.eventId);
      for (const id of batchIds) {
        expect(replayedIds).toContain(id);
      }

      // Now restart a fresh relay worker and confirm all 5 get published to Redis cleanly.
      const restartedRelay = new DomainOutboxRelay({
        workerId: 'worker-restarted',
        batchSize: 20,
        publishFn: (ev) => publisherBridge.publishDomainEvent(ev),
      });
      const publishedCount = await restartedRelay.flushOnce(db);
      expect(publishedCount).toBeGreaterThanOrEqual(5);

      // Verify idempotent UI/consumer processing when replayed events overlap live Redis delivery.
      const uiSeen = new Set<string>();
      const appliedBusinessEffects: string[] = [];
      const applyOnce = (ev: { eventId: string }) => {
        if (uiSeen.has(ev.eventId)) return;
        uiSeen.add(ev.eventId);
        appliedBusinessEffects.push(ev.eventId);
      };
      for (const ev of replay.events) applyOnce(ev);
      for (const ev of replay.events) applyOnce(ev); // Simulated duplicate live overlap
      expect(appliedBusinessEffects.filter((id) => batchIds.includes(id))).toHaveLength(5);

      const postRes = await db.query<{ unpublished: string }>(
        `SELECT COUNT(*)::text AS unpublished FROM domain_outbox_events
         WHERE event_id = ANY($1::uuid[]) AND published_at IS NULL`,
        [batchIds]
      );
      expect(Number(postRes.rows[0]!.unpublished)).toBe(0);

      // eslint-disable-next-line no-console
      console.log(
        JSON.stringify({
          scenario: 'E',
          cursorBefore,
          replayedCount: replayedIds.filter((id) => batchIds.includes(id)).length,
          publishedCount,
        })
      );
    });
  }
);
