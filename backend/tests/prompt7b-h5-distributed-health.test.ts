import crypto from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { wrapPgQueryable, type DatabaseClient } from '../src/config/database.js';
import {
  EventHealthRegistry,
  type LocalInstanceDiagnostics,
} from '../src/modules/events/event-health-registry.service.js';
import { enqueueDomainEvent } from '../src/modules/events/domain-outbox.service.js';

const PG_URL = process.env['TEST_DATABASE_URL'] || process.env['DATABASE_URL'] || '';
const RUN_PG = process.env['RUN_PG_CONCURRENCY_TESTS'] === '1' && PG_URL.startsWith('postgres');

const describePg = RUN_PG ? describe : describe.skip;

function makeDiag(overrides: Partial<LocalInstanceDiagnostics> = {}): LocalInstanceDiagnostics {
  return {
    activeSseStreams: 2,
    relay: {
      active: true,
      totalRelayed: 10,
      totalErrors: 1,
      totalRecoveredClaims: 0,
      lastTickAt: new Date().toISOString(),
    },
    replay: {
      replayRequestsTotal: 4,
      resyncRequiredTotal: 1,
    },
    sweep: {
      active: true,
      totalRuns: 5,
      totalErrors: 0,
      totalLockSkips: 2,
      totalAssignmentsTimedOut: 1,
      totalReferralsExpired: 0,
      totalTenantsSkippedNoAdmin: 0,
      totalTenantsFailed: 0,
      retentionOutboxDeleted: 0,
      retentionIdempotencyDeleted: 0,
    },
    redis: {
      redisConfigured: true,
      publisherConnected: true,
      subscriberConnected: true,
    },
    ...overrides,
  };
}

describePg('Prompt 7B / H5 — Distributed Event-Health Registry (Native PG16)', () => {
  let db: DatabaseClient;
  let tenantAId = '';
  let tenantBId = '';
  const instAId = `test-inst-a-${crypto.randomUUID().slice(0, 8)}`;
  const instBId = `test-inst-b-${crypto.randomUUID().slice(0, 8)}`;
  const instStaleId = `test-inst-stale-${crypto.randomUUID().slice(0, 8)}`;
  const instStoppedId = `test-inst-stopped-${crypto.randomUUID().slice(0, 8)}`;

  beforeAll(async () => {
    db = wrapPgQueryable(new pg.Pool({ connectionString: PG_URL, max: 4 }), true);
    const tA = await db.query<{ id: string }>(
      `INSERT INTO tenants (tenant_code, name, jurisdiction_code, status)
       VALUES ($1, 'Prompt 7B H5 Tenant A', 'TRICITY', 'ACTIVE')
       RETURNING id`,
      [`P7B-H5-A-${crypto.randomUUID().slice(0, 6)}`]
    );
    const tB = await db.query<{ id: string }>(
      `INSERT INTO tenants (tenant_code, name, jurisdiction_code, status)
       VALUES ($1, 'Prompt 7B H5 Tenant B', 'TRICITY', 'ACTIVE')
       RETURNING id`,
      [`P7B-H5-B-${crypto.randomUUID().slice(0, 6)}`]
    );
    tenantAId = tA.rows[0]!.id;
    tenantBId = tB.rows[0]!.id;

    // Seed tenant-scoped durable DLQ replay audit records (1 in A, 2 in B)
    await db.query(
      `INSERT INTO audit_events (tenant_id, actor_role, action, entity_type, entity_id, reason, source, event_timestamp)
       VALUES ($1,'ADMIN','OUTBOX_DLQ_REPLAY_REQUESTED','domain_outbox_events',$2,'test','EVENTS_ADMIN_API',CURRENT_TIMESTAMP)`,
      [tenantAId, crypto.randomUUID()]
    );
    await db.query(
      `INSERT INTO audit_events (tenant_id, actor_role, action, entity_type, entity_id, reason, source, event_timestamp)
       VALUES ($1,'ADMIN','OUTBOX_DLQ_REPLAY_REQUESTED','domain_outbox_events',$2,'test','EVENTS_ADMIN_API',CURRENT_TIMESTAMP),
              ($1,'ADMIN','OUTBOX_DLQ_REPLAY_REQUESTED','domain_outbox_events',$3,'test','EVENTS_ADMIN_API',CURRENT_TIMESTAMP)`,
      [tenantBId, crypto.randomUUID(), crypto.randomUUID()]
    );
    await enqueueDomainEvent(db, {
      tenantId: tenantAId,
      eventType: 'mission.status.changed',
      channelScope: 'TENANT',
      visibilityScope: 'INTERNAL',
      payload: {},
      isSimulated: true,
    });
  });

  afterAll(async () => {
    if (db) {
      await db.query(`DELETE FROM event_runtime_instances WHERE instance_id = ANY($1::text[])`, [
        [instAId, instBId, instStaleId, instStoppedId],
      ]);
      if (tenantAId && tenantBId) {
        await db.query(`DELETE FROM domain_outbox_events WHERE tenant_id = ANY($1::uuid[])`, [
          [tenantAId, tenantBId],
        ]);
      }
      await db.close();
    }
  });

  it('G/I: two independent instances report identical durable global totals and distinct per-instance stats without double counting', async () => {
    const regA = new EventHealthRegistry({ instanceId: instAId, staleAfterMs: 60_000 });
    const regB = new EventHealthRegistry({ instanceId: instBId, staleAfterMs: 60_000 });
    const now = new Date();

    // Concurrent upserts across repeated ticks (idempotent per instance_id)
    await Promise.all([
      regA.recordHeartbeat(db, makeDiag({ activeSseStreams: 3, relay: { active: true, totalRelayed: 20, totalErrors: 0, totalRecoveredClaims: 1, lastTickAt: now.toISOString() }, replay: { replayRequestsTotal: 7, resyncRequiredTotal: 1 } }), { now }),
      regB.recordHeartbeat(db, makeDiag({ activeSseStreams: 5, relay: { active: true, totalRelayed: 35, totalErrors: 2, totalRecoveredClaims: 0, lastTickAt: now.toISOString() }, replay: { replayRequestsTotal: 9, resyncRequiredTotal: 3 } }), { now }),
    ]);
    // Re-write same cumulative values -> totals MUST NOT double-count!
    await regA.recordHeartbeat(db, makeDiag({ activeSseStreams: 3, relay: { active: true, totalRelayed: 20, totalErrors: 0, totalRecoveredClaims: 1, lastTickAt: now.toISOString() }, replay: { replayRequestsTotal: 7, resyncRequiredTotal: 1 } }), { now });

    const viewA = await regA.getDistributedHealth(db, tenantAId, { now });
    const viewB = await regB.getDistributedHealth(db, tenantAId, { now });

    expect(viewA.globalMetrics.dlqReplaysRequestedTotal).toBe(1);
    expect(viewB.globalMetrics.dlqReplaysRequestedTotal).toBe(1);
    expect(viewA.globalMetrics.summedInstanceDiagnostics.relayTotalRelayed).toBe(
      viewB.globalMetrics.summedInstanceDiagnostics.relayTotalRelayed
    );

    const rowA = viewA.instances.find((i) => i.instanceId === instAId)!;
    const rowB = viewA.instances.find((i) => i.instanceId === instBId)!;
    expect(rowA.activeSseStreams).toBe(3);
    expect(rowB.activeSseStreams).toBe(5);
    expect(rowA.isCurrentInstance).toBe(true);
    expect(rowB.isCurrentInstance).toBe(false);

    // Tenant isolation on durable audit metrics
    const viewTenantB = await regA.getDistributedHealth(db, tenantBId, { now });
    expect(viewTenantB.globalMetrics.dlqReplaysRequestedTotal).toBe(2);
  });

  it('H: detects stale instances, honors STOPPED status, and prunes only expired stopped rows', async () => {
    const now = new Date();
    const staleReg = new EventHealthRegistry({ instanceId: instStaleId, staleAfterMs: 60_000 });
    const stoppedReg = new EventHealthRegistry({ instanceId: instStoppedId, staleAfterMs: 60_000 });

    const twoMinsAgo = new Date(now.getTime() - 120_000);
    const twoDaysAgo = new Date(now.getTime() - 48 * 3_600_000);

    await staleReg.recordHeartbeat(db, makeDiag({ activeSseStreams: 1 }), { now: twoMinsAgo });
    await stoppedReg.recordHeartbeat(db, makeDiag({ activeSseStreams: 0 }), {
      now: twoDaysAgo,
      statusOverride: 'STOPPED',
    });

    const health = await staleReg.getDistributedHealth(db, tenantAId, { now });
    const staleRow = health.instances.find((i) => i.instanceId === instStaleId)!;
    const stoppedRow = health.instances.find((i) => i.instanceId === instStoppedId)!;

    expect(staleRow.freshness).toBe('STALE');
    expect(stoppedRow.freshness).toBe('STOPPED');
    expect(health.dataQuality.partialReporting).toBe(true);
    expect(health.dataQuality.staleInstancesCount).toBeGreaterThanOrEqual(1);

    // Prune stopped rows older than 24h; stale active row MUST survive!
    await staleReg.pruneStoppedInstances(db, 24, now);
    const afterPrune = await staleReg.getDistributedHealth(db, tenantAId, { now });
    expect(afterPrune.instances.some((i) => i.instanceId === instStoppedId)).toBe(false);
    expect(afterPrune.instances.some((i) => i.instanceId === instStaleId)).toBe(true);
  });

  it('J: reports unavailable sources honestly when database is null', async () => {
    const reg = new EventHealthRegistry({ instanceId: instAId });
    const health = await reg.getDistributedHealth(null, tenantAId);
    expect(health.dataQuality.instanceRegistryAvailable).toBe(false);
    expect(health.dataQuality.auditMetricsAvailable).toBe(false);
    expect(health.dataQuality.partialReporting).toBe(true);
    expect(health.dataQuality.unavailableSources).toEqual(
      expect.arrayContaining([
        'DATABASE_UNAVAILABLE',
        'INSTANCE_REGISTRY_UNAVAILABLE',
        'AUDIT_METRICS_UNAVAILABLE',
      ])
    );
    expect(health.globalMetrics.dlqReplaysRequestedTotal).toBeNull();
    expect(health.globalMetrics.instancesActiveCount).toBeNull();
  });
});
