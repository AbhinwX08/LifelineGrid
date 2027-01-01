import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { closeDatabasePool, getDatabaseClient, type DatabaseClient } from '../src/config/database.js';
import { runMigrations } from '../src/db/migrations.js';
import { runSeeds } from '../src/db/seed.js';
import { resolveDemoSeedPassword } from '../src/db/seed-credentials.js';
import { SEED_IDS } from '../src/db/seed-ids.js';
import { DEMO_CM_ID } from '../src/db/seed-cm-demo.js';
import { getHospitalRecommendationsForMission } from '../src/modules/referrals/hospital-matching.service.js';
import { getDispatcherMissionQueue } from '../src/db/repositories/dashboard-read-models.js';
import type { AuthenticatedPrincipal } from '../src/common/types/roles.js';

const DEMO_PASSWORD = process.env['DEMO_SEED_PASSWORD'] || 'LifelineDemo!2026';

describe('Demo Seed Safety, Provenance, Hospital Capacity, Historical Separation & Idempotency', () => {
  let db: DatabaseClient;
  const app = createApp();

  beforeAll(async () => {
    const client = await getDatabaseClient();
    if (!client) throw new Error('Expected test database client');
    db = client;
    await runMigrations(db);
    await runSeeds(db);
  });

  afterAll(async () => {
    await closeDatabasePool();
  });

  it('requires explicit DEMO_SEED_PASSWORD outside automated tests without leaking secrets', async () => {
    const prevNodeEnv = process.env['NODE_ENV'];
    const prevVitest = process.env['VITEST'];
    const prevPass = process.env['DEMO_SEED_PASSWORD'];
    try {
      process.env['NODE_ENV'] = 'development';
      delete process.env['VITEST'];
      delete process.env['DEMO_SEED_PASSWORD'];

      expect(() => resolveDemoSeedPassword()).toThrow(/DEMO_SEED_PASSWORD/);
      await expect(runSeeds(db)).rejects.toThrow(/DEMO_SEED_PASSWORD/);

      const secret = `TestExplicit_${crypto.randomUUID()}`;
      process.env['DEMO_SEED_PASSWORD'] = secret;
      expect(resolveDemoSeedPassword()).toBe(secret);

      // Production hard-block must still reject even when password is provided
      process.env['NODE_ENV'] = 'production';
      await expect(runSeeds(db)).rejects.toThrow(/NODE_ENV=production/);
    } finally {
      if (prevNodeEnv === undefined) delete process.env['NODE_ENV'];
      else process.env['NODE_ENV'] = prevNodeEnv;
      if (prevVitest === undefined) delete process.env['VITEST'];
      else process.env['VITEST'] = prevVitest;
      if (prevPass === undefined) delete process.env['DEMO_SEED_PASSWORD'];
      else process.env['DEMO_SEED_PASSWORD'] = prevPass;
    }
  });

  it('marks all default seed evidence, sources, credentials, and hospitals with explicit simulated provenance while preserving TRUSTNET states', async () => {
    const hospRes = await db.query<{ facility_code: string; info_source: string; is_demo: boolean; jurisdiction_code: string }>(
      `SELECT facility_code, info_source, is_demo, jurisdiction_code FROM hospitals WHERE tenant_id = $1`,
      [SEED_IDS.tenantDemo]
    );
    expect(hospRes.rows.length).toBe(6);
    expect(hospRes.rows.every((h) => h.is_demo === true)).toBe(true);
    expect(hospRes.rows.every((h) => h.info_source === 'SIMULATED_DEMO_REGISTRY')).toBe(true);
    expect(hospRes.rows.every((h) => h.jurisdiction_code === 'IN-DEMO-01')).toBe(true);

    const capRes = await db.query<{ source: string }>(`SELECT DISTINCT source FROM facility_capacity_records`);
    expect(capRes.rows.map((r) => r.source)).toEqual(['SIMULATED_DEMO_PORTAL']);

    const obsRes = await db.query<{ note: string }>(`SELECT note FROM facility_availability_observations`);
    expect(obsRes.rows.every((r) => /SIMULATED DEMO/i.test(r.note))).toBe(true);

    const ppRes = await db.query<{ verification_status: string; source_channel: string; status_reason: string }>(
      `SELECT verification_status, source_channel, status_reason FROM trustnet_passports WHERE tenant_id = $1`,
      [SEED_IDS.tenantDemo]
    );
    const states = new Set(ppRes.rows.map((r) => r.verification_status));
    expect(states.has('VERIFIED_CURRENT')).toBe(true);
    expect(states.has('REPORTED')).toBe(true);
    expect(states.has('STALE')).toBe(true);
    expect(states.has('UNKNOWN')).toBe(true);
    expect(states.has('SUSPENDED')).toBe(true);
    expect(ppRes.rows.every((r) => ['SIMULATION', 'SIMULATION_HOSPITAL_PORTAL'].includes(r.source_channel))).toBe(true);
    expect(ppRes.rows.every((r) => /SIMULATED DEMO/i.test(r.status_reason))).toBe(true);

    const srcRes = await db.query<{ source_name: string }>(`SELECT source_name FROM verification_sources`);
    expect(srcRes.rows.every((r) => /SIMULATED/i.test(r.source_name))).toBe(true);

    const credRes = await db.query<{ issuing_body: string }>(`SELECT issuing_body FROM professional_credentials`);
    expect(credRes.rows.every((r) => /Simulated Demo Registry/i.test(r.issuing_body))).toBe(true);
  });

  it('exposes simulated hospital capacity provenance in Hospital Overview and Hospital Matching APIs', async () => {
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'ed.northgate@demo.lifeline.test', password: DEMO_PASSWORD });
    expect(login.status).toBe(200);
    const rawCookie = login.headers['set-cookie'];
    const cookies = Array.isArray(rawCookie) ? rawCookie : rawCookie ? [rawCookie] : [];

    const overview = await request(app)
      .get('/api/v1/hospitals/me/overview')
      .set('Cookie', cookies);
    expect(overview.status).toBe(200);
    expect(overview.body.data.dataProvenance).toMatchObject({
      isSimulated: true,
      dataOrigin: 'SIMULATED_DEMO',
      infoSource: 'SIMULATED_DEMO_REGISTRY',
      capacityVerifiedExternally: false,
      label: 'SIMULATED · DEMO DATA',
    });

    const match = await getHospitalRecommendationsForMission(db, SEED_IDS.tenantDemo, SEED_IDS.mission1);
    expect(match.hospitals.length).toBeGreaterThan(0);
    expect(match.hospitals.every((h) => h.isDemo === true && h.isSimulatedCapacity === true)).toBe(true);
    expect(match.hospitals.every((h) => /SIMULATED DEMO/i.test(h.capacitySourceNote))).toBe(true);
  });

  it('labels CM-2026-DEMO-0001 as a preloaded historical sample, sorts active missions first, and keeps fresh cases clean', async () => {
    const dispPrincipal: AuthenticatedPrincipal = {
      userId: SEED_IDS.userDispatcher,
      sessionId: 'test-session',
      email: 'dispatch.maya@demo.lifeline.test',
      displayName: 'Dispatcher Maya Nair [DEMO]',
      tenantId: SEED_IDS.tenantDemo,
      role: 'DISPATCHER',
      roles: ['DISPATCHER'],
      organizationId: SEED_IDS.orgDispatch,
      workspaceType: 'DISPATCHER',
      permissions: [],
      jurisdictionCodes: ['IN-DEMO-01'],
      cityCodes: ['IN-DEMO-01'],
      memberships: [],
    };
    const queue = await getDispatcherMissionQueue(db, dispPrincipal);
    const histIdx = queue.findIndex((r) => r.mission_code === 'CM-2026-DEMO-0001');
    expect(histIdx).toBeGreaterThan(-1);
    expect(queue[histIdx]?.is_historical_sample).toBe(true);
    // All active non-closed missions must appear BEFORE the closed historical sample
    const firstActiveAfterHist = queue.slice(histIdx + 1).find((r) => r.current_state !== 'CLOSED');
    expect(firstActiveAfterHist).toBeUndefined();

    const closureRes = await db.query<{ summary: string }>(
      `SELECT summary FROM mission_closures WHERE care_mission_id = $1`,
      [DEMO_CM_ID]
    );
    expect(closureRes.rows[0]?.summary).toMatch(/PRELOADED HISTORICAL SAMPLE/i);

    // Create a fresh patient emergency request and confirm zero pre-filled dispatch/handover events
    const patLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'patient.kiran@demo.lifeline.test', password: DEMO_PASSWORD });
    expect(patLogin.status).toBe(200);
    const patRawCookie = patLogin.headers['set-cookie'];
    const setCookies = Array.isArray(patRawCookie)
      ? patRawCookie
      : patRawCookie
        ? [patRawCookie]
        : [];
    const csrf = setCookies.find((c) => c.startsWith('lg_csrf='))?.split(';')[0]?.split('=')[1] ?? '';
    const createRes = await request(app)
      .post('/api/v1/missions')
      .set('Cookie', setCookies)
      .set('X-CSRF-Token', csrf)
      .send({
        categoryCode: 'MEDICAL_EMERGENCY',
        location: {
          locationLabel: 'Fresh Test Landmark [DEMO]',
          villageOrLocality: 'Demo Metro',
          landmarkDescription: 'Near community park gate',
        },
        callbackReference: 'demo-cb-fresh-01',
        reportedSeverity: 'HIGH',
        idempotencyKey: `fresh-case-${crypto.randomUUID()}`,
      });
    expect(createRes.status).toBe(201);
    const freshId = createRes.body.data.mission.id as string;
    expect(freshId).not.toBe(DEMO_CM_ID);
    expect(createRes.body.data.mission.mission_code).not.toBe('CM-2026-DEMO-0001');

    const evRes = await db.query<{ event_type: string }>(
      `SELECT event_type FROM mission_events WHERE care_mission_id = $1`,
      [freshId]
    );
    const evTypes = evRes.rows.map((r) => r.event_type);
    expect(evTypes).not.toContain('assignment_accepted');
    expect(evTypes).not.toContain('facility_accepted');
    expect(evTypes).not.toContain('handover_acknowledged');
  });

  it('re-seeding is strictly idempotent and repairs stale misleading demo provenance without duplicates', async () => {
    // Simulate a legacy demo row with old misleading values
    await db.query(
      `UPDATE hospitals SET info_source = 'DEMO_REGISTRY' WHERE id = $1 AND is_demo = TRUE`,
      [SEED_IDS.hospCity]
    );
    await db.query(
      `UPDATE trustnet_passports SET source_channel = 'HOSPITAL_PORTAL' WHERE tenant_id = $1 AND resource_type = 'HOSPITAL'`,
      [SEED_IDS.tenantDemo]
    );

    const beforeCounts = {
      tenants: Number((await db.query<{ c: string }>(`SELECT COUNT(*)::text AS c FROM tenants`)).rows[0]!.c),
      hospitals: Number((await db.query<{ c: string }>(`SELECT COUNT(*)::text AS c FROM hospitals`)).rows[0]!.c),
      ambulances: Number((await db.query<{ c: string }>(`SELECT COUNT(*)::text AS c FROM ambulances`)).rows[0]!.c),
      passports: Number((await db.query<{ c: string }>(`SELECT COUNT(*)::text AS c FROM trustnet_passports`)).rows[0]!.c),
      pubTokens: Number((await db.query<{ c: string }>(`SELECT COUNT(*)::text AS c FROM mission_public_access_tokens WHERE care_mission_id = $1`, [DEMO_CM_ID])).rows[0]!.c),
    };

    await runSeeds(db);

    const afterCounts = {
      tenants: Number((await db.query<{ c: string }>(`SELECT COUNT(*)::text AS c FROM tenants`)).rows[0]!.c),
      hospitals: Number((await db.query<{ c: string }>(`SELECT COUNT(*)::text AS c FROM hospitals`)).rows[0]!.c),
      ambulances: Number((await db.query<{ c: string }>(`SELECT COUNT(*)::text AS c FROM ambulances`)).rows[0]!.c),
      passports: Number((await db.query<{ c: string }>(`SELECT COUNT(*)::text AS c FROM trustnet_passports`)).rows[0]!.c),
      pubTokens: Number((await db.query<{ c: string }>(`SELECT COUNT(*)::text AS c FROM mission_public_access_tokens WHERE care_mission_id = $1`, [DEMO_CM_ID])).rows[0]!.c),
    };

    const demoTenantCount = Number(
      (await db.query<{ c: string }>(`SELECT COUNT(*)::text AS c FROM tenants WHERE tenant_code = 'demo-metro'`)).rows[0]!.c
    );
    expect(afterCounts).toEqual(beforeCounts);
    expect(demoTenantCount).toBe(1);
    expect(afterCounts.pubTokens).toBe(1);

    const repairedHosp = await db.query<{ info_source: string }>(
      `SELECT info_source FROM hospitals WHERE id = $1`,
      [SEED_IDS.hospCity]
    );
    expect(repairedHosp.rows[0]?.info_source).toBe('SIMULATED_DEMO_REGISTRY');

    const repairedPp = await db.query<{ source_channel: string }>(
      `SELECT DISTINCT source_channel FROM trustnet_passports WHERE tenant_id = $1 AND resource_type = 'HOSPITAL'`,
      [SEED_IDS.tenantDemo]
    );
    expect(repairedPp.rows.map((r) => r.source_channel)).toEqual(['SIMULATION_HOSPITAL_PORTAL']);
  });
});
