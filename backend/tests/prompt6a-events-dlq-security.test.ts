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
  classifyOutboxErrorCategory,
  replayDeadLetterDomainEventDetailed,
  sanitizeOutboxError,
} from '../src/modules/events/domain-outbox.service.js';

const DEMO_PASSWORD = process.env['DEMO_SEED_PASSWORD'] ?? 'LifelineDemo!2026';

describe('Prompt 6A — Admin Event Health, DLQ Pagination/Filtering, Replay Safety & RBAC', () => {
  let db: DatabaseClient;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    const client = await getDatabaseClient();
    if (!client) throw new Error('Expected test database client');
    db = client;
    await runMigrations(db);
    await runSeeds(db);
    app = createApp();
  });

  afterAll(async () => {
    await closeDatabasePool();
  });

  async function loginAgent(email: string) {
    const agent = request.agent(app);
    const res = await agent.post('/api/v1/auth/login').send({ email, password: DEMO_PASSWORD });
    expect(res.status).toBe(200);
    const csrfCookie = (res.headers['set-cookie'] as string[] | undefined)?.find((c) =>
      c.startsWith('lg_csrf=')
    );
    const csrfToken = csrfCookie?.split(';')[0]?.split('=')[1] ?? '';
    return { agent, csrfToken };
  }

  it('sanitizes all 8 secret vectors (URLs, encoded, casing, nested JSON, auth headers, conn strings, stack traces, multi-secret)', () => {
    const cases: Array<{ raw: string; forbidden: string[]; expected: string }> = [
      {
        raw: 'Failed https://svc_user:TopSecretPass99@partner.example.com/hook',
        forbidden: ['svc_user', 'TopSecretPass99'],
        expected: 'https://[redacted]',
      },
      {
        raw: 'Bad query ?access_token%3DeyJ_ENCODED_999&password%3DEncPass123',
        forbidden: ['eyJ_ENCODED_999', 'EncPass123'],
        expected: '[redacted]',
      },
      {
        raw: 'AUTHORIZATION: BEARER UPPERCASE_JWT_ABC123 API_KEY=SK_UPPER_789 PASSWORD=CasePass1',
        forbidden: ['UPPERCASE_JWT_ABC123', 'SK_UPPER_789', 'CasePass1'],
        expected: '[redacted]',
      },
      {
        raw: '{"outer":{"auth":{"password":"NestedJsonPass!","refresh_token":"RefTokXYZ"},"ok":true}}',
        forbidden: ['NestedJsonPass!', 'RefTokXYZ'],
        expected: '[redacted]',
      },
      {
        raw: 'Authorization: Basic dXNlcjpwYXNzMTIzNA==; Cookie: lg_access=SECRET_COOKIE_VAL',
        forbidden: ['dXNlcjpwYXNzMTIzNA==', 'SECRET_COOKIE_VAL'],
        expected: '[redacted]',
      },
      {
        raw: 'Conn mongodb+srv://root:MongoPw@cluster.net/db amqp://mq:MqPw@broker:5672 rediss://u:Rp@cache:6380 postgresql://pg:PgPw@db:5432/x',
        forbidden: ['MongoPw', 'MqPw', 'Rp@cache', 'PgPw'],
        expected: '[redacted]',
      },
      {
        raw: 'Redis timeout\n    at publishEvent (/app/backend/src/secret-internal.ts:42:11)\n    at processTicks (node:internal:1:2)',
        forbidden: ['secret-internal.ts', 'processTicks'],
        expected: 'Redis timeout',
      },
      {
        raw: 'Multi failure redis://a:Pw1@h:6379 Bearer TokTwo22 api_key=KeyThree33',
        forbidden: ['Pw1@h', 'TokTwo22', 'KeyThree33'],
        expected: 'redis://[redacted]',
      },
    ];

    for (const c of cases) {
      const sanitized = sanitizeOutboxError(c.raw);
      for (const secret of c.forbidden) {
        expect(sanitized).not.toContain(secret);
      }
      expect(sanitized).toContain(c.expected);
    }

    expect(classifyOutboxErrorCategory(sanitizeOutboxError('Redis timeout'))).toBe('TIMEOUT');
    expect(classifyOutboxErrorCategory('Redis Pub/Sub refused')).toBe('REDIS_ERROR');
    expect(classifyOutboxErrorCategory('ECONNRESET socket hang up')).toBe('CONNECTION_ERROR');
    expect(classifyOutboxErrorCategory('Invalid JSON payload')).toBe('PAYLOAD_ERROR');
    expect(classifyOutboxErrorCategory(null)).toBe('UNKNOWN');
  });

  it('enforces 401 unauthenticated and 403 non-ADMIN least-privilege on health, DLQ, and replay', async () => {
    expect((await request(app).get('/api/v1/events/health')).status).toBe(401);
    expect((await request(app).get('/api/v1/events/dead-letter')).status).toBe(401);
    expect((await request(app).post('/api/v1/events/dead-letter/1/replay')).status).toBe(401);

    const { agent: patAgent, csrfToken: patCsrf } = await loginAgent(
      'patient.kiran@demo.lifeline.test'
    );
    expect((await patAgent.get('/api/v1/events/health')).status).toBe(403);
    expect((await patAgent.get('/api/v1/events/dead-letter')).status).toBe(403);
    expect(
      (
        await patAgent
          .post('/api/v1/events/dead-letter/1/replay')
          .set('X-CSRF-Token', patCsrf)
      ).status
    ).toBe(403);
  });

  it('reconciles event-health counts accurately, sanitizes DLQ, enforces tenant isolation & pagination', async () => {
    await db.query('DELETE FROM domain_outbox_events');
    const tenantBRes = await db.query<{ id: string }>(
      `INSERT INTO tenants (tenant_code, name, jurisdiction_code, status, is_demo)
       VALUES ('TENANT-B-6A', 'Tenant B 6A', 'TEST-B', 'ACTIVE', TRUE)
       RETURNING id`
    );
    const tenantBId = tenantBRes.rows[0]!.id;

    try {
      const nowIso = new Date().toISOString();
      const futureIso = new Date(Date.now() + 60_000).toISOString();

      // 1 pending (0 tries), 1 retrying (2 tries), 1 published, 2 DLQ in demo tenant, 1 DLQ in tenant B
      await db.query(
        `INSERT INTO domain_outbox_events (
           event_id, tenant_id, event_type, channel_scope, visibility_scope,
           payload, attempts, last_error, published_at, first_failed_at, last_failed_at, claim_expires_at
         ) VALUES
           ('6a000000-0000-4000-8000-000000000001', $1, 'mission.created', 'TENANT', 'INTERNAL', '{"secretClinical":"PHI-DO-NOT-EXPOSE"}'::jsonb, 0, NULL, NULL, NULL, NULL, NULL),
           ('6a000000-0000-4000-8000-000000000002', $1, 'mission.updated', 'TENANT', 'INTERNAL', '{}'::jsonb, 2, 'Redis timeout', NULL, $3, $3, NULL),
           ('6a000000-0000-4000-8000-000000000003', $1, 'mission.published', 'TENANT', 'INTERNAL', '{}'::jsonb, 1, NULL, $3, NULL, NULL, NULL),
           ('6a000000-0000-4000-8000-000000000004', $1, 'dlq.redis', 'MISSION', 'INTERNAL', '{"patientName":"SYNTHETIC-SECRET"}'::jsonb, 5, 'Redis Bearer secretToken123 failed', NULL, $3, $3, NULL),
           ('6a000000-0000-4000-8000-000000000005', $1, 'dlq.claimed', 'TENANT', 'INTERNAL', '{}'::jsonb, 5, 'ECONNRESET socket error', NULL, $3, $3, $4),
           ('6a000000-0000-4000-8000-000000000006', $2, 'dlq.other_tenant', 'TENANT', 'INTERNAL', '{}'::jsonb, 5, 'Other tenant failure', NULL, $3, $3, NULL)`,
        [SEED_IDS.tenantDemo, tenantBId, nowIso, futureIso]
      );

      const { agent: adminAgent, csrfToken } = await loginAgent('admin@demo.lifeline.test');

      // Metrics reconciliation
      const healthRes = await adminAgent.get('/api/v1/events/health');
      expect(healthRes.status).toBe(200);
      const outbox = healthRes.body.data.outbox;
      expect(outbox.dataSourceStatus).toBe('AVAILABLE');
      expect(outbox.pendingCount).toBe(2); // 0-try + 2-try unpublished non-claimed
      expect(outbox.publishedCount).toBe(1);
      expect(outbox.failedAttemptsCount).toBe(3); // 2-try + 2 DLQ
      expect(outbox.deadLetterCount).toBe(2); // Tenant B excluded!
      expect(outbox.retryDistribution).toEqual({
        attempts0: 1,
        attempts1to4: 1,
        deadLetter5Plus: 2,
      });
      expect(outbox.overallStatus).toBe('DEAD_LETTERED');
      expect(outbox.clientProcessingAckSupported).toBe(true);
      expect(outbox.externalAlertingSupported).toBe(false);
      expect(typeof outbox.collectedAt).toBe('string');

      // Invalid query params rejected with 400
      expect((await adminAgent.get('/api/v1/events/dead-letter?limit=500')).status).toBe(400);
      expect((await adminAgent.get('/api/v1/events/dead-letter?offset=-1')).status).toBe(400);
      expect(
        (
          await adminAgent.get(
            '/api/v1/events/dead-letter?dateFrom=2027-01-02T00:00:00Z&dateTo=2027-01-01T00:00:00Z'
          )
        ).status
      ).toBe(400);

      // Pagination & tenant isolation
      const page1 = await adminAgent.get('/api/v1/events/dead-letter?limit=1&offset=0');
      expect(page1.status).toBe(200);
      expect(page1.body.data.totalCount).toBe(2);
      expect(page1.body.data.hasMore).toBe(true);
      expect(page1.body.data.events).toHaveLength(1);

      // Filtering & payload sanitization
      const filtered = await adminAgent.get(
        '/api/v1/events/dead-letter?eventType=dlq.redis&channelScope=MISSION&errorCategory=REDIS_ERROR'
      );
      expect(filtered.status).toBe(200);
      expect(filtered.body.data.events).toHaveLength(1);
      const dlqEv = filtered.body.data.events[0];
      expect(dlqEv.lastError).toContain('Bearer [redacted]');
      expect(dlqEv.lastError).not.toContain('secretToken123');
      expect(dlqEv.payload).toBeUndefined();
      expect(JSON.stringify(filtered.body)).not.toContain('SYNTHETIC-SECRET');

      // Replay checks: lookup sequenceIds
      const idsRes = await db.query<{ event_id: string; id: string }>(
        `SELECT event_id, id::text FROM domain_outbox_events`
      );
      const idByEvent = new Map(idsRes.rows.map((r) => [r.event_id, r.id]));
      const pubSeq = idByEvent.get('6a000000-0000-4000-8000-000000000003')!;
      const dlqSeq = idByEvent.get('6a000000-0000-4000-8000-000000000004')!;
      const claimedSeq = idByEvent.get('6a000000-0000-4000-8000-000000000005')!;
      const otherTenantSeq = idByEvent.get('6a000000-0000-4000-8000-000000000006')!;

      // CSRF missing -> 403
      expect((await adminAgent.post(`/api/v1/events/dead-letter/${dlqSeq}/replay`)).status).toBe(
        403
      );
      // Malformed ID -> 400
      expect(
        (
          await adminAgent
            .post('/api/v1/events/dead-letter/not-a-number/replay')
            .set('X-CSRF-Token', csrfToken)
        ).status
      ).toBe(400);
      // Cross-tenant -> 404 (prevents enumeration)
      expect(
        (
          await adminAgent
            .post(`/api/v1/events/dead-letter/${otherTenantSeq}/replay`)
            .set('X-CSRF-Token', csrfToken)
        ).status
      ).toBe(404);
      // Already published -> 409 EVENT_ALREADY_PUBLISHED
      const pubReplay = await adminAgent
        .post(`/api/v1/events/dead-letter/${pubSeq}/replay`)
        .set('X-CSRF-Token', csrfToken);
      expect(pubReplay.status).toBe(409);
      expect(pubReplay.body.error?.code).toBe('EVENT_ALREADY_PUBLISHED');
      // Currently claimed -> 409 EVENT_CURRENTLY_CLAIMED
      const claimedReplay = await adminAgent
        .post(`/api/v1/events/dead-letter/${claimedSeq}/replay`)
        .set('X-CSRF-Token', csrfToken);
      expect(claimedReplay.status).toBe(409);
      expect(claimedReplay.body.error?.code).toBe('EVENT_CURRENTLY_CLAIMED');

      // Eligible replay succeeds once; duplicate replay conflicts with 409
      const okReplay = await adminAgent
        .post(`/api/v1/events/dead-letter/${dlqSeq}/replay`)
        .set('X-CSRF-Token', csrfToken);
      expect(okReplay.status).toBe(200);
      expect(okReplay.body.data.status).toBe('REQUEUED');
      expect(okReplay.body.data.deliveryGuaranteed).toBe(false);
      expect(typeof okReplay.body.data.requestId).toBe('string');

      const dupReplay = await adminAgent
        .post(`/api/v1/events/dead-letter/${dlqSeq}/replay`)
        .set('X-CSRF-Token', csrfToken);
      expect(dupReplay.status).toBe(409);
      expect(dupReplay.body.error?.code).toBe('EVENT_NOT_ELIGIBLE');

      // Verify original failure timestamps preserved + audit event recorded with requestId
      const rowAfter = await db.query<{
        attempts: number;
        first_failed_at: string | null;
        last_failed_at: string | null;
      }>(`SELECT attempts, first_failed_at, last_failed_at FROM domain_outbox_events WHERE id = $1::bigint`, [
        dlqSeq,
      ]);
      expect(Number(rowAfter.rows[0]?.attempts)).toBe(0);
      expect(rowAfter.rows[0]?.first_failed_at).not.toBeNull();
      expect(rowAfter.rows[0]?.last_failed_at).not.toBeNull();

      const auditRes = await db.query<{ action: string; previous_state_ref: { requestId?: string } }>(
        `SELECT action, previous_state_ref
         FROM audit_events
         WHERE action = 'OUTBOX_DLQ_REPLAY_REQUESTED'
           AND entity_id = '6a000000-0000-4000-8000-000000000004'`
      );
      expect(auditRes.rows).toHaveLength(1);
      expect(auditRes.rows[0]?.previous_state_ref?.requestId).toBe(okReplay.body.data.requestId);

      // Simultaneous replay race test (direct service level) -> exactly one REQUEUED winner
      await db.query(
        `UPDATE domain_outbox_events SET attempts = 5, last_error = 'retry fail' WHERE id = $1::bigint`,
        [dlqSeq]
      );
      const outcomes = await Promise.all([
        replayDeadLetterDomainEventDetailed(db, SEED_IDS.tenantDemo, dlqSeq, {
          userId: SEED_IDS.userAdmin,
          role: 'ADMIN',
        }),
        replayDeadLetterDomainEventDetailed(db, SEED_IDS.tenantDemo, dlqSeq, {
          userId: SEED_IDS.userAdmin,
          role: 'ADMIN',
        }),
      ]);
      expect(outcomes.filter((o) => o === 'REQUEUED')).toHaveLength(1);
      expect(outcomes.filter((o) => o === 'NOT_ELIGIBLE')).toHaveLength(1);
    } finally {
      await db.query('DELETE FROM domain_outbox_events WHERE tenant_id = $1', [tenantBId]);
      await db.query('DELETE FROM tenants WHERE id = $1', [tenantBId]);
    }
  });
});
