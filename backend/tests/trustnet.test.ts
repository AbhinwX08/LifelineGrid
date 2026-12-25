import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { closeDatabasePool, getDatabaseClient } from '../src/config/database.js';
import { runMigrations } from '../src/db/migrations.js';
import { runSeeds } from '../src/db/seed.js';
import { deterministicUuid, SEED_IDS } from '../src/db/seed-ids.js';
import { sweepExpiredPassports } from '../src/modules/trustnet/trustnet.service.js';

const DEMO_PASSWORD = process.env['DEMO_SEED_PASSWORD'] || 'LifelineDemo!2026';

function getCookies(res: request.Response): string[] {
  const raw = res.headers['set-cookie'];
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') return [raw];
  return [];
}

async function loginAs(app: ReturnType<typeof createApp>, email: string) {
  const res = await request(app)
    .post('/api/v1/auth/login')
    .send({ email, password: DEMO_PASSWORD });
  expect(res.status).toBe(200);
  return { cookies: getCookies(res), csrf: res.body.data.csrfToken as string };
}

describe('TRUSTNET Evidence Passport, One-Tap Shift Check-In & Hospital Trust History', () => {
  const app = createApp();

  beforeAll(async () => {
    const db = await getDatabaseClient();
    if (!db) throw new Error('Test DB not initialized');
    await runMigrations(db);
    await runSeeds(db);
  });

  afterAll(async () => {
    await closeDatabasePool();
  });

  it('exposes all 5 canonical truth states to dispatchers with provenance', async () => {
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const res = await request(app)
      .get('/api/v1/trustnet/resources?resourceType=AMBULANCE')
      .set('Cookie', disp.cookies);

    expect(res.status).toBe(200);
    const states = new Set(res.body.data.resources.map((r: { verification_status: string }) => r.verification_status));
    expect(states).toContain('VERIFIED_CURRENT');
    expect(states).toContain('REPORTED');
    expect(states).toContain('STALE');
    expect(states).toContain('UNKNOWN');
    expect(states).toContain('SUSPENDED');
  });

  it('submits evidence as REPORTED (never auto-verified) and restricts verify/reject to supervisors', async () => {
    const crew = await loginAs(app, 'crew.c3@demo.lifeline.test');
    const admin = await loginAs(app, 'admin@demo.lifeline.test');

    const submitted = await request(app)
      .post('/api/v1/trustnet/evidence')
      .set('Cookie', crew.cookies)
      .set('X-CSRF-Token', crew.csrf)
      .send({
        resourceId: SEED_IDS.ambC3,
        resourceKind: 'AMBULANCE',
        organizationId: SEED_IDS.orgOpMetro,
        evidenceTypeCode: 'EQUIPMENT_CHECKLIST',
        assertionSummary: 'Oxygen cylinder replacement reported for AMB-C3.',
      });
    expect(submitted.status).toBe(201);
    expect(submitted.body.data.evidence.verification_state).toBe('REPORTED');
    expect(submitted.body.data.evidence.review_decision).toBe('PENDING');

    const evId = submitted.body.data.evidence.id as string;

    // Crew CANNOT self-verify
    const deniedVerify = await request(app)
      .post(`/api/v1/trustnet/evidence/${evId}/verify`)
      .set('Cookie', crew.cookies)
      .set('X-CSRF-Token', crew.csrf)
      .send({ reason: 'Trying to self verify' });
    expect(deniedVerify.status).toBe(403);

    // Admin verifies evidence -> VERIFIED_CURRENT
    const verified = await request(app)
      .post(`/api/v1/trustnet/evidence/${evId}/verify`)
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrf)
      .send({ reason: 'Checked against supervisor inspection log.' });
    expect(verified.status).toBe(200);
    expect(verified.body.data.resultingState).toBe('VERIFIED_CURRENT');

    // Resource state history preserves provenance
    const hist = await request(app)
      .get(`/api/v1/trustnet/resources/${SEED_IDS.ambC3}/history`)
      .set('Cookie', admin.cookies);
    expect(hist.status).toBe(200);
    expect(hist.body.data.history.length).toBeGreaterThanOrEqual(1);
  });

  it('supports one-tap YES shift check-in (2h validity, idempotent), blocks unauthorized crew & suspended units', async () => {
    const crewC3 = await loginAs(app, 'crew.c3@demo.lifeline.test');
    const crewC4 = await loginAs(app, 'crew.c4@demo.lifeline.test');
    const crewA1 = await loginAs(app, 'crew.a1@demo.lifeline.test');

    const shiftC3 = deterministicUuid('shift:CREW-C3');
    const shiftA1 = deterministicUuid('shift:CREW-A1');

    // Unauthorized crew (C4) cannot check in for C3's shift
    const denied = await request(app)
      .post(`/api/v1/trustnet/shifts/${shiftC3}/check-in`)
      .set('Cookie', crewC4.cookies)
      .set('X-CSRF-Token', crewC4.csrf)
      .send({ idempotencyKey: 'idem-unauth-c4' });
    expect(denied.status).toBe(403);

    // Suspended unit (AMB-A1) cannot self-refresh
    const suspendedCheck = await request(app)
      .post(`/api/v1/trustnet/shifts/${shiftA1}/check-in`)
      .set('Cookie', crewA1.cookies)
      .set('X-CSRF-Token', crewA1.csrf)
      .send({ idempotencyKey: 'idem-susp-a1' });
    expect(suspendedCheck.status).toBe(409);
    expect(suspendedCheck.body.error.code).toBe('RESOURCE_SUSPENDED');

    // Valid one-tap YES check-in by assigned crew C3
    const yes = await request(app)
      .post(`/api/v1/trustnet/shifts/${shiftC3}/check-in`)
      .set('Cookie', crewC3.cookies)
      .set('X-CSRF-Token', crewC3.csrf)
      .send({ idempotencyKey: 'idem-yes-c3-001' });
    expect(yes.status).toBe(201);
    expect(yes.body.data.readinessStatus).toBe('VERIFIED_CURRENT');
    expect(yes.body.data.checkIn.validity_minutes).toBe(120);
    expect(yes.body.data.checkIn.disclaimer).toContain('does not constitute independent');

    // Duplicate check-in is idempotent
    const dup = await request(app)
      .post(`/api/v1/trustnet/shifts/${shiftC3}/check-in`)
      .set('Cookie', crewC3.cookies)
      .set('X-CSRF-Token', crewC3.csrf)
      .send({ idempotencyKey: 'idem-yes-c3-001' });
    expect(dup.status).toBe(200);
    expect(dup.body.data.deduplicated).toBe(true);
  });

  it('handles NO issue workflow (minor = no auto-suspend; critical = immediate restriction)', async () => {
    const crewC4 = await loginAs(app, 'crew.c4@demo.lifeline.test');
    const shiftC4 = deterministicUuid('shift:CREW-C4');

    const minor = await request(app)
      .post(`/api/v1/trustnet/shifts/${shiftC4}/report-issue`)
      .set('Cookie', crewC4.cookies)
      .set('X-CSRF-Token', crewC4.csrf)
      .send({ issueCategory: 'STRETCHER_ISSUE', severity: 'MINOR', explanation: 'Latch stiff but functional.' });
    expect(minor.status).toBe(201);
    expect(minor.body.data.triggeredRestriction).toBe(false);
    expect(minor.body.data.resultingPassportStatus).toBe('REPORTED');

    const critical = await request(app)
      .post(`/api/v1/trustnet/shifts/${shiftC4}/report-issue`)
      .set('Cookie', crewC4.cookies)
      .set('X-CSRF-Token', crewC4.csrf)
      .send({ issueCategory: 'OXYGEN_READINESS', severity: 'CRITICAL_SAFETY', explanation: 'Main oxygen valve leak.' });
    expect(critical.status).toBe(201);
    expect(critical.body.data.triggeredRestriction).toBe(true);
    expect(critical.body.data.resultingPassportStatus).toBe('SUSPENDED');
  });

  it('expires VERIFIED_CURRENT passports to STALE and gates suspend/reinstate to ADMIN', async () => {
    const db = await getDatabaseClient();
    const future = new Date(Date.now() + 24 * 3_600_000);
    const sweep = await sweepExpiredPassports(db!, SEED_IDS.tenantDemo, future);
    expect(sweep.expiredCount).toBeGreaterThanOrEqual(1);

    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const admin = await loginAs(app, 'admin@demo.lifeline.test');

    // Dispatcher cannot suspend/reinstate
    const denied = await request(app)
      .post(`/api/v1/trustnet/resources/${SEED_IDS.ambA1}/reinstate`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ reason: 'Unauthorized attempt' });
    expect(denied.status).toBe(403);

    // Admin reinstates AMB-A1 -> lands on UNKNOWN requiring fresh verification
    const reinstated = await request(app)
      .post(`/api/v1/trustnet/resources/${SEED_IDS.ambA1}/reinstate`)
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrf)
      .send({ reason: 'Defibrillator replaced; awaiting fresh check.' });
    expect(reinstated.status).toBe(200);
    expect(reinstated.body.data.currentStatus).toBe('UNKNOWN');
  });

  it('calculates factual Hospital Trust History honestly and enforces cross-org isolation', async () => {
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const hospNg = await loginAs(app, 'ed.northgate@demo.lifeline.test');

    // Riverview has 1 matched handover -> 100% (1/1)
    const rv = await request(app)
      .get(`/api/v1/trustnet/hospitals/${SEED_IDS.hospRiverview}/trust-history`)
      .set('Cookie', disp.cookies);
    expect(rv.status).toBe(200);
    expect(rv.body.data.handoverMatch).toMatchObject({
      percentage: 100,
      numerator: 1,
      denominator: 1,
    });
    expect(rv.body.data.reReferrals.unexplainedCount).toBe(0);

    // Northgate has 0 completed handovers -> INSUFFICIENT_HISTORY honestly (never invents 98%!)
    const ng = await request(app)
      .get(`/api/v1/trustnet/hospitals/${SEED_IDS.hospNorthgate}/trust-history`)
      .set('Cookie', hospNg.cookies);
    expect(ng.status).toBe(200);
    expect(ng.body.data.status).toBe('INSUFFICIENT_HISTORY');
    expect(ng.body.data.handoverMatch.label).toBe('INSUFFICIENT HISTORY');

    // Northgate CANNOT inspect Riverview's Trust History or Metro EMS passport
    const crossHosp = await request(app)
      .get(`/api/v1/trustnet/hospitals/${SEED_IDS.hospRiverview}/trust-history`)
      .set('Cookie', hospNg.cookies);
    expect(crossHosp.status).toBe(403);

    const crossAmb = await request(app)
      .get(`/api/v1/trustnet/resources/${SEED_IDS.ambC3}/passport`)
      .set('Cookie', hospNg.cookies);
    expect(crossAmb.status).toBe(403);
  });
});
