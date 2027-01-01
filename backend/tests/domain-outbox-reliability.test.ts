import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createInMemoryPGliteClient,
  type DatabaseClient,
} from '../src/config/database.js';
import { EventPubSubBridge } from '../src/config/redis-pubsub.js';
import { runMigrations } from '../src/db/migrations.js';
import { runSeeds } from '../src/db/seed.js';
import { SEED_IDS } from '../src/db/seed-ids.js';
import {
  isEventAuthorizedForRecipient,
  type DomainEventEnvelope,
} from '../src/modules/events/domain-events.types.js';
import {
  domainEventBus,
  DomainOutboxRelay,
  enqueueDomainEvent,
  getMissedDomainEvents,
  listDeadLetterDomainEvents,
  MAX_RELAY_ATTEMPTS,
  replayDeadLetterDomainEvent,
} from '../src/modules/events/domain-outbox.service.js';

describe('Phase 01C — Domain Outbox Post-Commit Relay & Failure Scenarios', () => {
  let db: DatabaseClient;

  beforeAll(async () => {
    db = createInMemoryPGliteClient();
    await runMigrations(db);
    await runSeeds(db);
  });

  afterAll(async () => {
    await db.close();
  });

  async function clearOutbox() {
    await db.query('DELETE FROM domain_outbox_events');
  }

  it('1. Transaction rollback: enqueued event is discarded and never published', async () => {
    await clearOutbox();
    const published: DomainEventEnvelope[] = [];
    const relay = new DomainOutboxRelay({
      publishFn: (ev) => {
        published.push(ev);
        return true;
      },
    });

    await expect(
      db.withTransaction(async (tx) => {
        await enqueueDomainEvent(tx, {
          eventId: 'aaaaaaaa-0000-4000-8000-000000000001',
          tenantId: SEED_IDS.tenantDemo,
          eventType: 'mission.status.changed',
          channelScope: 'TENANT',
          visibilityScope: 'PUBLIC_STATUS',
          payload: { step: 'rollback' },
          isSimulated: true,
        });
        throw new Error('simulated business rollback');
      })
    ).rejects.toThrow('simulated business rollback');

    const count = await relay.flushOnce(db);
    expect(count).toBe(0);
    expect(published).toHaveLength(0);
  });

  it('2 & 3. Transaction commit & successful relay: broadcasts strictly AFTER DB commit', async () => {
    await clearOutbox();
    const eventId = 'aaaaaaaa-0000-4000-8000-000000000002';
    await db.withTransaction(async (tx) => {
      await enqueueDomainEvent(tx, {
        eventId,
        tenantId: SEED_IDS.tenantDemo,
        eventType: 'mission.assigned',
        channelScope: 'TENANT',
        visibilityScope: 'PUBLIC_STATUS',
        payload: { unit: 'AMB-1' },
        isSimulated: true,
      });
    });

    let publishedAtDuringCallback: string | null = null;
    const relay = new DomainOutboxRelay({
      publishFn: (ev) => {
        publishedAtDuringCallback = ev.eventId;
        return true;
      },
    });

    // Wrap a fake postgres-engine client to confirm published_at is set before publishFn fires
    let committed = false;
    const wrappedDb: DatabaseClient = {
      engine: 'postgres',
      query: (text, params) => db.query(text, params),
      exec: (sql) => db.exec(sql),
      async withTransaction(fn) {
        const res = await db.withTransaction(fn);
        committed = true;
        return res;
      },
      close: async () => {},
    };

    let sawCommittedTrue = false;
    const orderedRelay = new DomainOutboxRelay({
      publishFn: (ev) => {
        sawCommittedTrue = committed;
        publishedAtDuringCallback = ev.eventId;
        return true;
      },
    });

    const relayed = await orderedRelay.flushOnce(wrappedDb);
    expect(relayed).toBe(1);
    expect(sawCommittedTrue).toBe(true);
    expect(publishedAtDuringCallback).toBe(eventId);
    expect(relay.getHealth().totalRelayed).toBe(0);

    const row = await db.query<{ published_at: Date | null; attempts: number; last_error: string | null }>(
      `SELECT published_at, attempts, last_error FROM domain_outbox_events WHERE event_id = $1`,
      [eventId]
    );
    expect(row.rows[0]?.published_at).not.toBeNull();
    expect(row.rows[0]?.attempts).toBe(1);
    expect(row.rows[0]?.last_error).toBeNull();
  });

  it('4. BE-RECHECK-01: commit failure prevents phantom/uncommitted event publication', async () => {
    await clearOutbox();
    const eventId = 'aaaaaaaa-0000-4000-8000-000000000004';
    await enqueueDomainEvent(db, {
      eventId,
      tenantId: SEED_IDS.tenantDemo,
      eventType: 'alert.triggered',
      channelScope: 'TENANT',
      visibilityScope: 'PUBLIC_STATUS',
      payload: { reason: 'commit-failure-test' },
      isSimulated: true,
    });

    const published: DomainEventEnvelope[] = [];
    const failingCommitDb: DatabaseClient = {
      engine: 'postgres',
      query: (text, params) => db.query(text, params),
      exec: (sql) => db.exec(sql),
      async withTransaction(fn) {
        await db.withTransaction(fn);
        throw new Error('COMMIT failed: connection terminated');
      },
      close: async () => {},
    };

    const relay = new DomainOutboxRelay({
      publishFn: (ev) => {
        published.push(ev);
        return true;
      },
    });

    const relayed = await relay.flushOnce(failingCommitDb);
    expect(relayed).toBe(0);
    // CRITICAL: Zero events published when COMMIT failed!
    expect(published).toHaveLength(0);
  });

  it('5. Redis unavailable: local EventEmitter delivery succeeds gracefully', () => {
    const received: string[] = [];
    const unsub = domainEventBus.subscribe((ev) => received.push(ev.eventId));
    try {
      const ok = domainEventBus.publishAndBroadcast({
        sequenceId: '999',
        eventId: 'aaaaaaaa-0000-4000-8000-000000000005',
        tenantId: SEED_IDS.tenantDemo,
        eventType: 'patient.vitals.updated',
        channelScope: 'TENANT',
        visibilityScope: 'PUBLIC_STATUS',
        careMissionId: null,
        targetRole: null,
        targetOrgId: null,
        targetUserId: null,
        payload: { hr: 80 },
        isSimulated: true,
        occurredAt: new Date().toISOString(),
      });
      expect(ok).toBe(true);
      expect(received).toContain('aaaaaaaa-0000-4000-8000-000000000005');
    } finally {
      unsub();
    }
  });

  it('6. Post-commit publish exception: releases published_at for retry and succeeds on next tick', async () => {
    await clearOutbox();
    const eventId = 'aaaaaaaa-0000-4000-8000-000000000006';
    await enqueueDomainEvent(db, {
      eventId,
      tenantId: SEED_IDS.tenantDemo,
      eventType: 'hospital.capacity.updated',
      channelScope: 'TENANT',
      visibilityScope: 'PUBLIC_STATUS',
      payload: { beds: 4 },
      isSimulated: true,
    });

    let shouldThrow = true;
    const delivered: string[] = [];
    const relay = new DomainOutboxRelay({
      retryBackoffMs: 0,
      publishFn: (ev) => {
        if (shouldThrow) throw new Error('temporary publish crash');
        delivered.push(ev.eventId);
        return true;
      },
    });

    const first = await relay.flushOnce(db);
    expect(first).toBe(0);

    const midRow = await db.query<{ published_at: Date | null; attempts: number; last_error: string | null }>(
      `SELECT published_at, attempts, last_error FROM domain_outbox_events WHERE event_id = $1`,
      [eventId]
    );
    expect(midRow.rows[0]?.published_at).toBeNull();
    expect(midRow.rows[0]?.attempts).toBe(1);
    expect(midRow.rows[0]?.last_error).toContain('temporary publish crash');

    shouldThrow = false;
    const second = await relay.flushOnce(db);
    expect(second).toBe(1);
    expect(delivered).toEqual([eventId]);
  });

  it('7. Repeated publish rejection moves row to dead-letter queue and supports admin replay', async () => {
    await clearOutbox();
    const eventId = 'aaaaaaaa-0000-4000-8000-000000000007';
    const inserted = await enqueueDomainEvent(db, {
      eventId,
      tenantId: SEED_IDS.tenantDemo,
      eventType: 'alert.triggered',
      channelScope: 'TENANT',
      visibilityScope: 'PUBLIC_STATUS',
      payload: { reject: true },
      isSimulated: true,
    });

    const relay = new DomainOutboxRelay({ retryBackoffMs: 0, publishFn: () => false });
    for (let i = 0; i < MAX_RELAY_ATTEMPTS; i += 1) {
      await relay.flushOnce(db);
    }

    const dlq = await listDeadLetterDomainEvents(db, SEED_IDS.tenantDemo);
    expect(dlq.some((e) => e.eventId === eventId)).toBe(true);

    // Further ticks skip DLQ rows
    expect(await relay.flushOnce(db)).toBe(0);

    // Admin replay resets attempts and clears last_error
    const requeued = await replayDeadLetterDomainEvent(db, SEED_IDS.tenantDemo, inserted.sequenceId);
    expect(requeued).toBe(true);
    const dlqAfter = await listDeadLetterDomainEvents(db, SEED_IDS.tenantDemo);
    expect(dlqAfter.some((e) => e.eventId === eventId)).toBe(false);
  });

  it('8. Competing relay workers: postgres engine uses FOR UPDATE SKIP LOCKED', async () => {
    let observedSql = '';
    const spyDb: DatabaseClient = {
      engine: 'postgres',
      query: (text, params) => db.query(text, params),
      exec: (sql) => db.exec(sql),
      withTransaction: (fn) =>
        db.withTransaction(async (tx) => {
          const spyTx: DatabaseClient = {
            engine: 'postgres',
            async query(text, params) {
              if (text.includes('FROM domain_outbox_events')) observedSql = text;
              return tx.query(text, params);
            },
            exec: (sql) => tx.exec(sql),
            withTransaction: (inner) => inner(spyTx),
            close: async () => {},
          };
          return fn(spyTx);
        }),
      close: async () => {},
    };

    const relay = new DomainOutboxRelay();
    await relay.flushOnce(spyDb);
    expect(observedSql).toContain('FOR UPDATE SKIP LOCKED');
  });

  it('9. Duplicate event received: enqueue idempotency and Pub/Sub deduplication', async () => {
    await clearOutbox();
    const fixedId = 'aaaaaaaa-0000-4000-8000-000000000009';
    const a = await enqueueDomainEvent(db, {
      eventId: fixedId,
      tenantId: SEED_IDS.tenantDemo,
      eventType: 'simulation.stepped',
      channelScope: 'TENANT',
      visibilityScope: 'PUBLIC_STATUS',
      payload: { step: 1 },
      isSimulated: true,
    });
    const b = await enqueueDomainEvent(db, {
      eventId: fixedId,
      tenantId: SEED_IDS.tenantDemo,
      eventType: 'simulation.stepped',
      channelScope: 'TENANT',
      visibilityScope: 'PUBLIC_STATUS',
      payload: { step: 1 },
      isSimulated: true,
    });
    expect(b.sequenceId).toBe(a.sequenceId);

    const delivered: string[] = [];
    const bridge = new EventPubSubBridge({
      instanceId: 'receiver-instance',
      handlers: {
        onMissionEvent: () => {},
        onTrustnetEvent: () => {},
        onDomainEvent: (ev) => delivered.push(ev.eventId),
      },
    });
    const wire = JSON.stringify({
      originInstanceId: 'sender-instance',
      channelKind: 'domain',
      emittedAt: new Date().toISOString(),
      payload: a,
    });
    expect(bridge.handleIncomingMessage('domain', wire)).toBe(true);
    expect(bridge.handleIncomingMessage('domain', wire)).toBe(false);
    expect(delivered).toHaveLength(1);
  });

  it('10. Invalid envelope payload is rejected before publish and retained for retry/DLQ', async () => {
    await clearOutbox();
    const eventId = 'aaaaaaaa-0000-4000-8000-000000000010';
    // Insert a row whose event_type exceeds DomainEventEnvelopeSchema max length (128)
    await db.query(
      `INSERT INTO domain_outbox_events (
         event_id, tenant_id, event_type, channel_scope, visibility_scope, payload, is_simulated
       ) VALUES ($1, $2, $3, 'TENANT', 'PUBLIC_STATUS', '{}'::jsonb, TRUE)`,
      [eventId, SEED_IDS.tenantDemo, 'x'.repeat(200)]
    );

    const published: DomainEventEnvelope[] = [];
    const relay = new DomainOutboxRelay({
      publishFn: (ev) => {
        published.push(ev);
        return true;
      },
    });

    const relayed = await relay.flushOnce(db);
    expect(relayed).toBe(0);
    expect(published).toHaveLength(0);

    const row = await db.query<{ published_at: Date | null; attempts: number; last_error: string | null }>(
      `SELECT published_at, attempts, last_error FROM domain_outbox_events WHERE event_id = $1`,
      [eventId]
    );
    expect(row.rows[0]?.published_at).toBeNull();
    expect(row.rows[0]?.attempts).toBe(1);
    expect(row.rows[0]?.last_error).toContain('Invalid domain event envelope');
  });

  it('11. Tenant isolation: cross-tenant replay and delivery are strictly blocked', async () => {
    await clearOutbox();
    const eventId = 'aaaaaaaa-0000-4000-8000-000000000011';
    const env = await enqueueDomainEvent(db, {
      eventId,
      tenantId: SEED_IDS.tenantDemo,
      eventType: 'mission.status.changed',
      channelScope: 'TENANT',
      visibilityScope: 'PUBLIC_STATUS',
      payload: { ok: true },
      isSimulated: true,
    });

    const otherTenant = '00000000-0000-4000-8000-999999999999';
    expect(
      isEventAuthorizedForRecipient(env, {
        tenantId: otherTenant,
        userId: 'other-user',
        role: 'ADMIN',
        organizationIds: [],
      })
    ).toBe(false);

    const replay = await getMissedDomainEvents(
      db,
      {
        tenantId: otherTenant,
        userId: 'other-user',
        role: 'ADMIN',
        organizationIds: [],
      },
      '0'
    );
    expect(replay.events).toHaveLength(0);
  });

  it('12. SSE subscriber disconnect: stream closer cleans up safely without disrupting bus', () => {
    let closedCount = 0;
    const unreg = domainEventBus.registerStreamCloser(() => {
      closedCount += 1;
      throw new Error('socket already destroyed');
    });
    const received: string[] = [];
    const unsub = domainEventBus.subscribe((ev) => received.push(ev.eventId));

    domainEventBus.shutdownAllStreams();
    expect(closedCount).toBe(1);
    unreg();
    unsub();

    // Subsequent publish succeeds with zero residual errors
    const after: string[] = [];
    const unsub2 = domainEventBus.subscribe((ev) => after.push(ev.eventId));
    try {
      domainEventBus.publishAndBroadcast({
        sequenceId: '1000',
        eventId: 'aaaaaaaa-0000-4000-8000-000000000012',
        tenantId: SEED_IDS.tenantDemo,
        eventType: 'simulation.completed',
        channelScope: 'TENANT',
        visibilityScope: 'PUBLIC_STATUS',
        careMissionId: null,
        targetRole: null,
        targetOrgId: null,
        targetUserId: null,
        payload: {},
        isSimulated: true,
        occurredAt: new Date().toISOString(),
      });
      expect(after).toEqual(['aaaaaaaa-0000-4000-8000-000000000012']);
      expect(received).toHaveLength(0);
    } finally {
      unsub2();
    }
  });
});
