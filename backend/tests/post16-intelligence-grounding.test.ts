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

const DEMO_PASSWORD = process.env['DEMO_SEED_PASSWORD'] || 'LifelineDemo!2026';

function getCookies(res: request.Response): string[] {
  const raw = res.headers['set-cookie'];
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') return [raw];
  return [];
}

async function loginAs(app: ReturnType<typeof createApp>, email: string) {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password: DEMO_PASSWORD });
  expect(res.status).toBe(200);
  return { cookies: getCookies(res), csrf: String(res.body.data?.csrfToken ?? '') };
}

describe('Post-Prompt 1.6 — Two-Layer Knowledge, Live DB Grounding & Hackathon Judge Intelligence', () => {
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
    await closeDatabasePool();
  });

  it('answers hackathon judge questions accurately from Layer A verified facts across all roles without leaking Layer B', async () => {
    const patient = await loginAs(app, 'patient.kiran@demo.lifeline.test');
    const admin = await loginAs(app, 'admin@demo.lifeline.test');

    // ABDM / e-RaktKosh / OSRM honesty
    const integ = await request(app)
      .post('/api/v1/chatbots/AST_PATIENT/ask')
      .set('Cookie', patient.cookies)
      .set('x-csrf-token', patient.csrf)
      .send({ question: 'Is Lifeline Grid integrated with ABDM, e-RaktKosh, or live OSRM traffic?' });
    expect(integ.status).toBe(200);
    expect(integ.body.data.answer).toMatch(/No\./);
    expect(integ.body.data.citations[0].id).toBe('SHARED-003');
    expect(integ.body.data.citations.every((c: { id: string }) => !c.id.startsWith('SENTINEL-'))).toBe(true);

    // Actual live stack (Express 5 + PG 16 + PostGIS + React 18 — NOT mythologized FastAPI)
    const stack = await request(app)
      .post('/api/v1/chatbots/AST_ADMIN/ask')
      .set('Cookie', admin.cookies)
      .set('x-csrf-token', admin.csrf)
      .send({ question: 'What technology stack does the live Lifeline Grid implementation use?' });
    expect(stack.status).toBe(200);
    expect(stack.body.data.answer).toContain('Express 5');
    expect(stack.body.data.answer).toContain('PostgreSQL 16');
    expect(stack.body.data.citations[0].id).toBe('SHARED-002');

    // Booking app differentiation
    const diff = await request(app)
      .post('/api/v1/chatbots/AST_PATIENT/ask')
      .set('Cookie', patient.cookies)
      .set('x-csrf-token', patient.csrf)
      .send({ question: 'How is Lifeline Grid different from a conventional ambulance booking app?' });
    expect(diff.status).toBe(200);
    expect(diff.body.data.citations[0].id).toBe('SHARED-001');
    expect(diff.body.data.citations.every((c: { id: string }) => !c.id.startsWith('VECTOR-'))).toBe(true);

    // Database schema grounding
    const schema = await request(app)
      .post('/api/v1/chatbots/AST_ADMIN/ask')
      .set('Cookie', admin.cookies)
      .set('x-csrf-token', admin.csrf)
      .send({ question: 'How are Care Missions, referrals, and audit events connected in the database schema?' });
    expect(schema.status).toBe(200);
    expect(schema.body.data.answer).toContain('care_missions');
    expect(schema.body.data.answer).toContain('referral_requests');
    expect(schema.body.data.answer).toContain('trustnet_passports');
  });

  it('returns authorized read-only LIVE DB SNAPSHOTS scoped strictly to each role and tenant', async () => {
    const cases = [
      { email: 'patient.kiran@demo.lifeline.test', id: 'AST_PATIENT', q: 'What is my current Care Mission status?' },
      { email: 'dispatch.maya@demo.lifeline.test', id: 'AST_DISPATCHER', q: 'How many active missions and verified hospitals are there right now?' },
      { email: 'crew.a1@demo.lifeline.test', id: 'AST_AMBULANCE', q: 'How many ambulances are available right now?' },
      { email: 'hospital.admin@demo.lifeline.test', id: 'AST_HOSPITAL', q: 'How many pending referrals do we have right now?' },
      { email: 'clinician.sanjay@demo.lifeline.test', id: 'AST_CLINICIAN', q: 'How many missions are in the database right now?' },
      { email: 'admin@demo.lifeline.test', id: 'AST_ADMIN', q: 'Give me the live database snapshot and migration count right now' },
    ];

    for (const c of cases) {
      const auth = await loginAs(app, c.email);
      const res = await request(app)
        .post(`/api/v1/chatbots/${c.id}/ask`)
        .set('Cookie', auth.cookies)
        .set('x-csrf-token', auth.csrf)
        .send({ question: c.q });

      expect(res.status).toBe(200);
      expect(res.body.data.intent).toBe('LIVE_DATA_QUERY');
      expect(res.body.data.liveDataUsed).toBe(true);
      expect(res.body.data.citations[0].id).toBe('LIVE-DB');
      expect(res.body.data.safetyNote).toContain('LIVE DB SNAPSHOT');
      expect(res.body.data.safetyNote).toContain('Synthetic demo environment');
    }
  });
});
