import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  closeDatabasePool,
  getDatabaseClient,
  type DatabaseClient,
} from '../src/config/database.js';
import { runMigrations } from '../src/db/migrations.js';
import { runSeeds } from '../src/db/seed.js';
import { SEED_IDS } from '../src/db/seed-ids.js';
import {
  domainEventBus,
  DomainOutboxRelay,
  enqueueDomainEvent,
  getMissedDomainEvents,
} from '../src/modules/events/domain-outbox.service.js';
import type { DomainEventEnvelope } from '../src/modules/events/domain-events.types.js';
import { missionOutboxBus } from '../src/modules/missions/mission.outbox.js';
import {
  oneTapShiftCheckIn,
  publishTrustnetShiftEvent,
} from '../src/modules/trustnet/trustnet.service.js';

describe('Prompt 1 — Eliminate legacy sequenceId="0" and unify domain event enqueueing', () => {
  let db: DatabaseClient;

  beforeAll(async () => {
    const client = await getDatabaseClient();
    if (!client) throw new Error('Test DB not initialized');
    db = client;
    await runMigrations(db);
    await runSeeds(db);
  });

  afterAll(async () => {
    await closeDatabasePool();
  });

  it('legacy missionOutboxBus and trustnetEventBus never emit synthetic sequenceId="0" to domainEventBus', () => {
    const captured: DomainEventEnvelope[] = [];
    const unsub = domainEventBus.subscribe((ev) => captured.push(ev));
    try {
      missionOutboxBus.publish({
        tenantId: SEED_IDS.tenantDemo,
        missionId: SEED_IDS.mission1,
        eventId: 'legacy-mission-test-1',
        eventType: 'mission_note_added',
        visibilityScope: 'CARE_TEAM',
        occurredAt: new Date().toISOString(),
      });
      publishTrustnetShiftEvent({
        tenantId: SEED_IDS.tenantDemo,
        ambulanceId: SEED_IDS.ambC3,
        vehicleCode: 'AMB-C3',
        status: 'VERIFIED_CURRENT',
        validUntil: new Date(Date.now() + 3600_000).toISOString(),
      });
      expect(captured).toEqual([]);
    } finally {
      unsub();
    }
  });

  it('rolls back domain_outbox_events when the surrounding transaction fails (zero orphan events)', async () => {
    const rolledBackId = '99999999-9999-4999-8999-999999999999';
    await expect(
      db.withTransaction(async (tx) => {
        await enqueueDomainEvent(tx, {
          eventId: rolledBackId,
          tenantId: SEED_IDS.tenantDemo,
          eventType: 'mission.event.recorded',
          channelScope: 'MISSION',
          visibilityScope: 'CARE_TEAM',
          careMissionId: SEED_IDS.mission1,
          payload: { shouldRollback: true },
        });
        throw new Error('simulated business failure');
      })
    ).rejects.toThrow('simulated business failure');

    const check = await db.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM domain_outbox_events WHERE event_id = $1`,
      [rolledBackId]
    );
    expect(Number(check.rows[0]!.cnt)).toBe(0);
  });

  it('enqueues real monotonic sequenceIds for TRUSTNET shift check-in and supports relay + replay', async () => {
    const shiftRes = await db.query<{ id: string; user_id: string; org_id: string }>(
      `SELECT csr.id, cm.user_id, ao.organization_id AS org_id
       FROM crew_shift_records csr
       JOIN crew_members cm ON cm.crew_id = csr.crew_id AND cm.status = 'ACTIVE'
       JOIN ambulances a ON a.id = csr.ambulance_id
       JOIN ambulance_operators ao ON ao.id = a.operator_id
       LEFT JOIN trustnet_passports tp ON tp.resource_id = a.id AND tp.resource_type = 'AMBULANCE'
       WHERE csr.shift_status = 'ACTIVE'
         AND a.tenant_id = $1
         AND COALESCE(tp.verification_status, 'UNKNOWN') NOT IN ('SUSPENDED', 'SUSPENDED_OUT_OF_SERVICE')
       LIMIT 1`,
      [SEED_IDS.tenantDemo]
    );
    expect(shiftRes.rows[0]).toBeDefined();
    const row = shiftRes.rows[0]!;

    const beforeMax = BigInt(
      (
        await db.query<{ max_id: string }>(
          `SELECT COALESCE(MAX(id), 0)::text AS max_id FROM domain_outbox_events`
        )
      ).rows[0]!.max_id
    );

    const crewPrincipal = {
      userId: row.user_id,
      tenantId: SEED_IDS.tenantDemo,
      email: 'crew@demo.lifeline.test',
      displayName: 'Crew Test',
      role: 'AMBULANCE_CREW' as const,
      roles: ['AMBULANCE_CREW' as const],
      workspaceType: 'AMBULANCE' as const,
      organizationId: row.org_id,
      jurisdictionCodes: [],
      cityCodes: [],
      permissions: [],
      memberships: [],
      sessionId: 'sess-p1',
      isDemo: true,
    };

    const res = await oneTapShiftCheckIn(db, crewPrincipal, row.id, {
      idempotencyKey: 'p1-checkin-idem-1',
    });
    expect(res.deduplicated).toBe(false);

    // Retry with same idempotencyKey must NOT create a duplicate domain event
    const dup = await oneTapShiftCheckIn(db, crewPrincipal, row.id, {
      idempotencyKey: 'p1-checkin-idem-1',
    });
    expect(dup.deduplicated).toBe(true);

    const persisted = await db.query<{ id: string; event_type: string; payload: { shiftId?: string } }>(
      `SELECT id::text, event_type, payload FROM domain_outbox_events
       WHERE id > $1::bigint AND event_type = 'trustnet.shift.updated'
       ORDER BY id ASC`,
      [String(beforeMax)]
    );
    expect(persisted.rows.length).toBe(1);
    const seqId = BigInt(persisted.rows[0]!.id);
    expect(seqId).toBeGreaterThan(beforeMax);
    expect(persisted.rows[0]!.payload.shiftId).toBe(row.id);

    // Relay broadcasts the real sequenceId envelope, never '0'
    const relayedEvents: DomainEventEnvelope[] = [];
    const unsub = domainEventBus.subscribe((ev) => relayedEvents.push(ev));
    try {
      const relay = new DomainOutboxRelay({ dbProvider: async () => db });
      const count = await relay.flushOnce(db);
      expect(count).toBeGreaterThanOrEqual(1);
      const match = relayedEvents.find((ev) => ev.eventType === 'trustnet.shift.updated');
      expect(match).toBeDefined();
      expect(BigInt(match!.sequenceId)).toBe(seqId);
      expect(match!.sequenceId).not.toBe('0');
    } finally {
      unsub();
    }

    // Last-Event-ID replay returns the TRUSTNET event cleanly for CARE_TEAM-authorized role
    const replay = await getMissedDomainEvents(
      db,
      {
        tenantId: SEED_IDS.tenantDemo,
        userId: SEED_IDS.userDispatcher,
        role: 'DISPATCHER',
        organizationIds: [SEED_IDS.orgDispatch],
      },
      String(beforeMax)
    );
    expect(replay.resyncRequired).toBe(false);
    expect(replay.events.some((e) => e.eventType === 'trustnet.shift.updated' && e.sequenceId !== '0')).toBe(
      true
    );
  });
});
