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
import { seedTricityDataset } from '../src/db/seed-tricity-dataset.js';

const DEMO_PASSWORD = process.env['DEMO_SEED_PASSWORD'] || 'LifelineDemo!2026';

async function loginAs(app: ReturnType<typeof createApp>, email: string) {
  const agent = request.agent(app);
  const res = await agent.post('/api/v1/auth/login').send({ email, password: DEMO_PASSWORD });
  expect(res.status).toBe(200);
  return agent;
}

describe('Prompt 11: Tricity Command Centre & Operations Map API', () => {
  const app = createApp();

  let db: DatabaseClient;

  beforeAll(async () => {
    const client = await getDatabaseClient();
    if (!client) throw new Error('Test DB not initialized');
    db = client;
    await runMigrations(db);
    await runSeeds(db);
    await db.withTransaction((tx) => seedTricityDataset(tx));
  });

  afterAll(async () => {
    await closeDatabasePool();
  });

  it('rejects unauthenticated and non-dispatcher/non-admin roles (patient, crew, hospital)', async () => {
    const unauth = await request(app).get('/api/v1/command-centre/overview');
    expect(unauth.status).toBe(401);

    for (const email of [
      'patient.kiran@demo.lifeline.test',
      'crew.c3@demo.lifeline.test',
      'ed.northgate@demo.lifeline.test',
    ]) {
      const agent = await loginAs(app, email);
      const ov = await agent.get('/api/v1/command-centre/overview');
      const mp = await agent.get('/api/v1/command-centre/map');
      expect(ov.status).toBe(403);
      expect(mp.status).toBe(403);
    }
  });

  it('returns real Tricity KPIs and six coverage zones with guardSeverity for authorized dispatcher', async () => {
    const dispatcher = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const res = await dispatcher.get('/api/v1/command-centre/overview');
    expect(res.status).toBe(200);

    const body = res.body.data;
    expect(body.dataOrigin).toBe('DATABASE_SYNTHETIC_DEMO');
    expect(body.kpis.totalRegisteredAmbulances).toBe(36);
    expect(body.districts.length).toBe(6);

    for (const d of body.districts) {
      expect(['NONE', 'ADVISORY', 'WARNING', 'CRITICAL_GAP']).toContain(d.guardSeverity);
      expect(['ADEQUATE', 'AT_MINIMUM', 'BELOW_RESERVE', 'NO_ELIGIBLE_UNITS']).toContain(
        d.coverageStatus
      );
      expect(typeof d.registeredCount).toBe('number');
      expect(typeof d.verifiedEligibleCount).toBe('number');
    }
  });

  it('returns map markers with truthful SIMULATED_LOCATION provenance, separate capacity state, and zero patient PII', async () => {
    const dispatcher = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const res = await dispatcher.get('/api/v1/command-centre/map');
    expect(res.status).toBe(200);

    const map = res.body.data;
    expect(map.dataOrigin).toBe('DATABASE_SYNTHETIC_DEMO');
    expect(map.ambulances.length).toBe(36);
    expect(map.hospitals.length).toBe(15);
    expect(map.zones.length).toBe(6);
    expect(map.missions.length).toBeGreaterThan(0);

    const withCoords = map.ambulances.filter((a: { latitude: number | null }) => a.latitude !== null);
    expect(withCoords.length).toBeGreaterThan(0);
    for (const a of withCoords) {
      expect(a.locationProvenance).toBe('SIMULATED_LOCATION');
      expect(a.phone_reference).toBeUndefined();
    }

    for (const h of map.hospitals) {
      expect(['CONFIRMED_AVAILABLE', 'CONSTRAINED', 'DIVERTING', 'UNCONFIRMED']).toContain(
        h.capacityConfirmationState
      );
      expect(Array.isArray(h.verifiedCapabilities)).toBe(true);
      expect(Array.isArray(h.reportedCapabilities)).toBe(true);
    }

    const serialized = JSON.stringify(map);
    expect(serialized).not.toContain('Kiran Desai');
    expect(serialized).not.toContain('Meera Joshi');
    expect(serialized).not.toContain('password_hash');
    expect(serialized).not.toContain('token_hash');
  });

  it('supports district zoneCode filtering on the operations map endpoint', async () => {
    const admin = await loginAs(app, 'admin@demo.lifeline.test');
    const res = await admin.get('/api/v1/command-centre/map?zoneCode=ZONE-CHANDIGARH');
    expect(res.status).toBe(200);

    const map = res.body.data;
    expect(map.ambulances.length).toBeGreaterThan(0);
    expect(
      map.ambulances.every((a: { zoneCode: string }) => a.zoneCode === 'ZONE-CHANDIGARH')
    ).toBe(true);
  });
});
