import crypto from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { wrapPgQueryable, type DatabaseClient } from '../src/config/database.js';
import {
  captureSnapshotWithCursor,
  computeSafeReplayCursor,
  enqueueDomainEvent,
  getMissedDomainEvents,
} from '../src/modules/events/domain-outbox.service.js';
import type { DomainEventRecipient } from '../src/modules/events/domain-events.types.js';

const PG_URL = process.env['TEST_DATABASE_URL'] || process.env['DATABASE_URL'] || '';
const RUN_PG = process.env['RUN_PG_CONCURRENCY_TESTS'] === '1' && PG_URL.startsWith('postgres');

const describePg = RUN_PG ? describe : describe.skip;

describePg('Prompt 7B / C2 — Atomic Snapshot & SSE Cursor Consistency (Native PG16)', () => {
  let dbA: DatabaseClient;
  let dbB: DatabaseClient;
  let tenantAId = '';
  let tenantBId = '';
  let recipientA: DomainEventRecipient;
  let recipientB: DomainEventRecipient;

  beforeAll(async () => {
    dbA = wrapPgQueryable(new pg.Pool({ connectionString: PG_URL, max: 4 }), true);
    dbB = wrapPgQueryable(new pg.Pool({ connectionString: PG_URL, max: 4 }), true);
    const tA = await dbA.query<{ id: string }>(
      `INSERT INTO tenants (tenant_code, name, jurisdiction_code, status)
       VALUES ($1, 'Prompt 7B C2 Tenant A', 'TRICITY', 'ACTIVE')
       RETURNING id`,
      [`P7B-C2-A-${crypto.randomUUID().slice(0, 6)}`]
    );
    const tB = await dbA.query<{ id: string }>(
      `INSERT INTO tenants (tenant_code, name, jurisdiction_code, status)
       VALUES ($1, 'Prompt 7B C2 Tenant B', 'TRICITY', 'ACTIVE')
       RETURNING id`,
      [`P7B-C2-B-${crypto.randomUUID().slice(0, 6)}`]
    );
    tenantAId = tA.rows[0]!.id;
    tenantBId = tB.rows[0]!.id;
    recipientA = {
      tenantId: tenantAId,
      userId: crypto.randomUUID(),
      role: 'ADMIN',
      organizationIds: [],
      authorizedMissionIds: new Set(),
    };
    recipientB = {
      tenantId: tenantBId,
      userId: crypto.randomUUID(),
      role: 'ADMIN',
      organizationIds: [],
      authorizedMissionIds: new Set(),
    };
  });

  afterAll(async () => {
    if (dbA && tenantAId && tenantBId) {
      await dbA.query(`DELETE FROM domain_outbox_events WHERE tenant_id = ANY($1::uuid[])`, [
        [tenantAId, tenantBId],
      ]);
      await dbA.query(`DELETE FROM tenants WHERE id = ANY($1::uuid[])`, [[tenantAId, tenantBId]]);
    }
    await dbA?.close();
    await dbB?.close();
  });

  it('A: captures snapshot + syncCursor atomically and replays events committed after snapshot without gap or internal field leak', async () => {
    await enqueueDomainEvent(dbA, {
      tenantId: tenantAId,
      eventType: 'mission.status.changed',
      channelScope: 'TENANT',
      visibilityScope: 'INTERNAL',
      payload: { marker: 'before-snapshot' },
      isSimulated: true,
    });

    const snap = await captureSnapshotWithCursor(dbA, tenantAId, async (tx) => {
      const res = await tx.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM domain_outbox_events WHERE tenant_id = $1`,
        [tenantAId]
      );
      return Number(res.rows[0]?.cnt ?? '0');
    });

    expect(snap.data).toBe(1);
    expect(snap.syncCursor.cursorVersion).toBe(1);
    expect(/^\d+$/.test(snap.syncCursor.safeCursor)).toBe(true);
    expect(Object.keys(snap.syncCursor).sort()).toEqual([
      'cursorVersion',
      'latestSequenceId',
      'safeCursor',
      'snapshotCapturedAt',
    ]);

    // Event committed strictly between REST snapshot and SSE connect
    const after = await enqueueDomainEvent(dbB, {
      tenantId: tenantAId,
      eventType: 'mission.status.changed',
      channelScope: 'TENANT',
      visibilityScope: 'INTERNAL',
      payload: { marker: 'between-snapshot-and-sse' },
      isSimulated: true,
    });

    const replay = await getMissedDomainEvents(dbB, recipientA, snap.syncCursor.safeCursor);
    expect(replay.resyncRequired).toBe(false);
    expect(replay.events.map((e) => e.eventId)).toContain(after.eventId);
    expect(BigInt(replay.safeCursor)).toBeGreaterThanOrEqual(BigInt(after.sequenceId));
  });

  it('B: commit-order inversion keeps safeCursor behind open lower-seq tx and recovers both events after commit', async () => {
    const baseline = await computeSafeReplayCursor(dbA, tenantAId);
    const { Pool } = await import('pg');
    const pool = new Pool({ connectionString: PG_URL, max: 3 });
    const txAClient = await pool.connect();
    try {
      await txAClient.query('BEGIN');
      // txA starts earlier and allocates the lower sequence id, staying uncommitted.
      const evARes = await txAClient.query<{ id: string; event_id: string }>(
        `INSERT INTO domain_outbox_events (
           event_id, tenant_id, event_type, channel_scope, visibility_scope,
           payload, is_simulated, occurred_at
         ) VALUES ($1,$2,'mission.status.changed','TENANT','INTERNAL',$3::jsonb,true,CURRENT_TIMESTAMP)
         RETURNING id::text, event_id`,
        [crypto.randomUUID(), tenantAId, JSON.stringify({ marker: 'txA-slow' })]
      );
      const evAId = evARes.rows[0]!.id;
      const evAEventId = evARes.rows[0]!.event_id;

      // txB allocates a higher sequence id and commits FIRST.
      const evB = await enqueueDomainEvent(dbB, {
        tenantId: tenantAId,
        eventType: 'mission.status.changed',
        channelScope: 'TENANT',
        visibilityScope: 'INTERNAL',
        payload: { marker: 'txB-fast' },
        isSimulated: true,
      });
      expect(BigInt(evB.sequenceId)).toBeGreaterThan(BigInt(evAId));

      // Replay while txA is still open MUST pin safeCursor strictly below evAId.
      const midReplay = await getMissedDomainEvents(dbB, recipientA, baseline.safeCursor);
      expect(midReplay.resyncRequired).toBe(false);
      expect(BigInt(midReplay.safeCursor)).toBeLessThan(BigInt(evAId));
      expect(midReplay.events.map((e) => e.eventId)).toContain(evB.eventId);
      expect(midReplay.events.map((e) => e.eventId)).not.toContain(evAEventId);

      // Now txA commits late.
      await txAClient.query('COMMIT');

      // Client reconnects using the pinned safeCursor -> receives BOTH evA and evB!
      const finalReplay = await getMissedDomainEvents(dbB, recipientA, midReplay.safeCursor);
      expect(finalReplay.resyncRequired).toBe(false);
      const ids = finalReplay.events.map((e) => e.eventId);
      expect(ids).toContain(evAEventId);
      expect(ids).toContain(evB.eventId);
      expect(BigInt(finalReplay.safeCursor)).toBeGreaterThanOrEqual(BigInt(evB.sequenceId));
    } finally {
      txAClient.release();
      await pool.end();
    }
  });

  it('C/D/E: cross-instance replay (dbA -> dbB) recovers events written during Redis outage without duplicates', async () => {
    const snap = await captureSnapshotWithCursor(dbA, tenantAId, async () => 'ok');
    const e1 = await enqueueDomainEvent(dbA, {
      tenantId: tenantAId,
      eventType: 'referral.created',
      channelScope: 'TENANT',
      visibilityScope: 'INTERNAL',
      payload: { step: 1 },
      isSimulated: true,
    });
    const e2 = await enqueueDomainEvent(dbA, {
      tenantId: tenantAId,
      eventType: 'referral.accepted',
      channelScope: 'TENANT',
      visibilityScope: 'INTERNAL',
      payload: { step: 2 },
      isSimulated: true,
    });

    // Reconnect against independent DB pool/instance dbB
    const replay = await getMissedDomainEvents(dbB, recipientA, snap.syncCursor.safeCursor);
    expect(replay.resyncRequired).toBe(false);
    const eventIds = replay.events.map((e) => e.eventId);
    expect(eventIds).toContain(e1.eventId);
    expect(eventIds).toContain(e2.eventId);
    expect(new Set(eventIds).size).toBe(eventIds.length);
  });

  it('F: isolates tenants and forces resync_required on foreign-tenant or invalid cursors', async () => {
    const bEv = await enqueueDomainEvent(dbA, {
      tenantId: tenantBId,
      eventType: 'mission.status.changed',
      channelScope: 'TENANT',
      visibilityScope: 'INTERNAL',
      payload: { tenant: 'B' },
      isSimulated: true,
    });
    const aEv = await enqueueDomainEvent(dbA, {
      tenantId: tenantAId,
      eventType: 'mission.status.changed',
      channelScope: 'TENANT',
      visibilityScope: 'INTERNAL',
      payload: { tenant: 'A' },
      isSimulated: true,
    });

    // Tenant B querying from '0' MUST NOT receive Tenant A events
    const bReplay = await getMissedDomainEvents(dbB, recipientB, '0');
    expect(bReplay.events.some((e) => e.eventId === aEv.eventId)).toBe(false);
    expect(bReplay.events.some((e) => e.eventId === bEv.eventId)).toBe(true);

    // Tenant B supplying a cursor strictly higher than its own latestSequenceId MUST trigger resync
    const futureCursor = String(BigInt(aEv.sequenceId) + 1000n);
    const foreignReplay = await getMissedDomainEvents(dbB, recipientB, futureCursor);
    expect(foreignReplay.resyncRequired).toBe(true);

    // Malformed cursor MUST trigger resync
    const badReplay = await getMissedDomainEvents(dbB, recipientB, 'not-a-number');
    expect(badReplay.resyncRequired).toBe(true);
  });
});
