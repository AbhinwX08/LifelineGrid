import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import {
  closeDatabasePool,
  getDatabaseClient,
  type DatabaseClient,
} from '../src/config/database.js';
import { runMigrations } from '../src/db/migrations.js';
import { runSeeds } from '../src/db/seed.js';
import { SEED_IDS } from '../src/db/seed-ids.js';
import {
  isEventAuthorizedForRecipient,
  type DomainEventEnvelope,
  type DomainEventRecipient,
} from '../src/modules/events/domain-events.types.js';
import {
  domainEventBus,
  DomainOutboxRelay,
  enqueueDomainEvent,
  getMissedDomainEvents,
} from '../src/modules/events/domain-outbox.service.js';

const DEMO_PASSWORD = process.env['DEMO_SEED_PASSWORD'] || 'LifelineDemo!2026';

function makeEnv(overrides: Partial<DomainEventEnvelope> = {}): DomainEventEnvelope {
  return {
    sequenceId: '1',
    eventId: 'evt-1',
    tenantId: SEED_IDS.tenantDemo,
    eventType: 'patient.vitals.updated',
    channelScope: 'MISSION',
    visibilityScope: 'CARE_TEAM',
    careMissionId: SEED_IDS.mission1,
    targetRole: null,
    targetOrgId: null,
    targetUserId: null,
    payload: { hr: 88 },
    isSimulated: true,
    occurredAt: new Date().toISOString(),
    ...overrides,
  };
}

describe('Phase 1 — Unified Domain Outbox, Relay & Multiplexed Workspace SSE', () => {
  const app = createApp();
  let db: DatabaseClient;

  beforeAll(async () => {
    const client = await getDatabaseClient();
    if (!client) throw new Error('Test DB not initialized');
    db = client;
    await runMigrations(db);
    await runSeeds(db);
  });

  afterAll(async () => {
    domainEventBus.shutdownAllStreams();
    await closeDatabasePool();
  });

  it('enforces strict tenant, role, visibility, org, and mission authorization on every event', () => {
    const patient: DomainEventRecipient = {
      tenantId: SEED_IDS.tenantDemo,
      userId: SEED_IDS.userPatient1,
      role: 'PATIENT',
      organizationIds: [],
      authorizedMissionIds: new Set([SEED_IDS.mission1]),
    };
    const otherTenantAdmin: DomainEventRecipient = {
      tenantId: '00000000-0000-4000-8000-999999999999',
      userId: 'other-admin',
      role: 'ADMIN',
      organizationIds: [],
    };
    const hospital: DomainEventRecipient = {
      tenantId: SEED_IDS.tenantDemo,
      userId: SEED_IDS.userHospNorthgate,
      role: 'HOSPITAL',
      organizationIds: [SEED_IDS.orgHospNorthgate],
      authorizedMissionIds: new Set([SEED_IDS.mission1]),
    };
    const dispatcher: DomainEventRecipient = {
      tenantId: SEED_IDS.tenantDemo,
      userId: SEED_IDS.userDispatcher,
      role: 'DISPATCHER',
      organizationIds: [SEED_IDS.orgDispatch],
    };

    // Hard tenant isolation
    expect(isEventAuthorizedForRecipient(makeEnv(), otherTenantAdmin)).toBe(false);

    // Patient cannot see INTERNAL or CARE_TEAM events
    expect(isEventAuthorizedForRecipient(makeEnv({ visibilityScope: 'CARE_TEAM' }), patient)).toBe(false);
    expect(isEventAuthorizedForRecipient(makeEnv({ visibilityScope: 'INTERNAL' }), patient)).toBe(false);

    // Patient CAN see PATIENT_VISIBLE for own mission, NOT another mission
    expect(
      isEventAuthorizedForRecipient(makeEnv({ visibilityScope: 'PATIENT_VISIBLE' }), patient)
    ).toBe(true);
    expect(
      isEventAuthorizedForRecipient(
        makeEnv({ visibilityScope: 'PATIENT_VISIBLE', careMissionId: SEED_IDS.mission2 }),
        patient
      )
    ).toBe(false);

    // Hospital sees ORG-scoped events only for its own org
    expect(
      isEventAuthorizedForRecipient(
        makeEnv({ channelScope: 'ORG', careMissionId: null, targetOrgId: SEED_IDS.orgHospNorthgate }),
        hospital
      )
    ).toBe(true);
    expect(
      isEventAuthorizedForRecipient(
        makeEnv({ channelScope: 'ORG', careMissionId: null, targetOrgId: SEED_IDS.orgHospCity }),
        hospital
      )
    ).toBe(false);

    // Dispatcher sees tenant operational events, NOT ADMIN-only ROLE events
    expect(
      isEventAuthorizedForRecipient(
        makeEnv({ channelScope: 'ROLE', targetRole: 'ADMIN', careMissionId: null }),
        dispatcher
      )
    ).toBe(false);
    expect(
      isEventAuthorizedForRecipient(
        makeEnv({ channelScope: 'ROLE', targetRole: 'DISPATCHER', careMissionId: null }),
        dispatcher
      )
    ).toBe(true);
  });

  it('enqueues idempotently inside a transaction, relays unpublished rows, and replays missed authorized events', async () => {
    const fixedEventId = '11111111-1111-4111-8111-111111111111';
    const privateEventId = '22222222-2222-4222-8222-222222222222';
    const publicEventId = '33333333-3333-4333-8333-333333333333';

    const first = await db.withTransaction(async (tx) => {
      const a = await enqueueDomainEvent(tx, {
        eventId: fixedEventId,
        tenantId: SEED_IDS.tenantDemo,
        eventType: 'patient.vitals.updated',
        channelScope: 'MISSION',
        visibilityScope: 'PATIENT_VISIBLE',
        careMissionId: SEED_IDS.mission1,
        payload: { heartRateBpm: 92, spo2Pct: 96 },
        isSimulated: true,
      });
      // Duplicate eventId inside same or retried tx is idempotent
      const dup = await enqueueDomainEvent(tx, {
        eventId: fixedEventId,
        tenantId: SEED_IDS.tenantDemo,
        eventType: 'patient.vitals.updated',
        channelScope: 'MISSION',
        visibilityScope: 'PATIENT_VISIBLE',
        careMissionId: SEED_IDS.mission1,
        payload: { heartRateBpm: 92, spo2Pct: 96 },
        isSimulated: true,
      });
      expect(dup.sequenceId).toBe(a.sequenceId);

      await enqueueDomainEvent(tx, {
        eventId: privateEventId,
        tenantId: SEED_IDS.tenantDemo,
        eventType: 'alert.triggered',
        channelScope: 'ROLE',
        visibilityScope: 'INTERNAL',
        targetRole: 'ADMIN',
        payload: { severity: 'HIGH' },
        isSimulated: true,
      });

      await enqueueDomainEvent(tx, {
        eventId: publicEventId,
        tenantId: SEED_IDS.tenantDemo,
        eventType: 'simulation.started',
        channelScope: 'TENANT',
        visibilityScope: 'PUBLIC_STATUS',
        payload: { scenario: 'cardiac-deterioration' },
        isSimulated: true,
      });

      return a;
    });

    const received: DomainEventEnvelope[] = [];
    const unsub = domainEventBus.subscribe((ev) => received.push(ev));
    try {
      const relay = new DomainOutboxRelay({ dbProvider: async () => db });
      const relayedCount = await relay.flushOnce(db);
      expect(relayedCount).toBe(3);

      // Re-running relay delivers zero duplicates (all marked published_at)
      const secondRelayCount = await relay.flushOnce(db);
      expect(secondRelayCount).toBe(0);
      expect(received.some((e) => e.eventId === fixedEventId)).toBe(true);
    } finally {
      unsub();
    }

    // Last-Event-ID replay filters strictly for PATIENT recipient
    const replayPatient = await getMissedDomainEvents(
      db,
      {
        tenantId: SEED_IDS.tenantDemo,
        userId: SEED_IDS.userPatient1,
        role: 'PATIENT',
        organizationIds: [],
        authorizedMissionIds: new Set([SEED_IDS.mission1]),
      },
      String(BigInt(first.sequenceId) - 1n)
    );
    expect(replayPatient.resyncRequired).toBe(false);
    const replayIds = replayPatient.events.map((e) => e.eventId);
    expect(replayIds).toContain(fixedEventId);
    expect(replayIds).toContain(publicEventId);
    expect(replayIds).not.toContain(privateEventId);

    // Invalid Last-Event-ID triggers resyncRequired
    const badReplay = await getMissedDomainEvents(
      db,
      {
        tenantId: SEED_IDS.tenantDemo,
        userId: SEED_IDS.userAdmin,
        role: 'ADMIN',
        organizationIds: [],
      },
      'not-a-number'
    );
    expect(badReplay.resyncRequired).toBe(true);
  });

  it('protects /api/v1/events/health and /api/v1/events/stream with authentication', async () => {
    const unauthHealth = await request(app).get('/api/v1/events/health');
    expect(unauthHealth.status).toBe(401);

    const unauthStream = await request(app).get('/api/v1/events/stream');
    expect(unauthStream.status).toBe(401);

    const agent = request.agent(app);
    const loginRes = await agent
      .post('/api/v1/auth/login')
      .send({ email: 'admin@demo.lifeline.test', password: DEMO_PASSWORD });
    expect(loginRes.status).toBe(200);

    const healthRes = await agent.get('/api/v1/events/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.data.bus).toBeDefined();
    expect(healthRes.body.data.relay).toBeDefined();
  });
});
