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

describe('Prompt 11 — Secure Referral Tokens, Lifecycle Integrity & Hospital-to-Hospital Security', () => {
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

  it('enforces hashed token storage, rotation, revocation, wrong-hospital rejection, optimistic concurrency & zero secret leakage', async () => {
    const dispatcher = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const riverview = await loginAs(app, 'ed.riverview@demo.lifeline.test');
    const northgate = await loginAs(app, 'ed.northgate@demo.lifeline.test');

    // Create a fresh mission for referral token lifecycle testing
    const intake = await request(app)
      .post('/api/v1/missions')
      .set('Cookie', dispatcher.cookies)
      .set('x-csrf-token', dispatcher.csrf)
      .send({
        categoryCode: 'CARDIAC_EVENT',
        jurisdictionCode: 'IN-DEMO-01',
        source: 'DISPATCHER_ASSISTED',
        location: {
          locationLabel: 'Prompt 11 Token Security Test Site',
          landmarkDescription: 'Near Main Junction',
          latitude: 12.978,
          longitude: 77.615,
          locationConfidence: 'HIGH',
          locationSource: 'DEVICE_GPS',
          isRuralArea: false,
        },
      });
    expect(intake.status).toBe(201);
    const missionId = intake.body.data.mission.id as string;

    // Create referral addressed to Riverview (NOT Northgate)
    const createRef = await request(app)
      .post(`/api/v1/missions/${missionId}/referrals`)
      .set('Cookie', dispatcher.cookies)
      .set('x-csrf-token', dispatcher.csrf)
      .send({
        receivingHospitalId: SEED_IDS.hospRiverview,
        requiredCapabilityCode: 'EMERGENCY_CARE',
        ttlMinutes: 30,
        idempotencyKey: `p11-ref-${Date.now()}`,
      });
    expect(createRef.status).toBe(201);
    const referralId = String(createRef.body.data.referral?.id ?? createRef.body.data.referralId);

    // 1. Token history hides token_hash completely
    const hist1 = await request(app)
      .get(`/api/v1/referrals/${referralId}/tokens`)
      .set('Cookie', dispatcher.cookies);
    expect(hist1.status).toBe(200);
    expect(hist1.body.data.tokens.length).toBe(1);
    expect(hist1.body.data.tokens[0].token_hash).toBeUndefined();

    // Wrong hospital cannot even inspect token history (403)
    const ngHist = await request(app)
      .get(`/api/v1/referrals/${referralId}/tokens`)
      .set('Cookie', northgate.cookies);
    expect(ngHist.status).toBe(403);

    // 2. Rotate token -> marks v1 SUPERSEDED, issues v2 plaintext ONCE only
    const rot1 = await request(app)
      .post(`/api/v1/referrals/${referralId}/tokens/rotate`)
      .set('Cookie', dispatcher.cookies)
      .set('x-csrf-token', dispatcher.csrf)
      .send({ reason: 'Routine rotation after suspected exposure', ttlMinutes: 30 });
    expect(rot1.status).toBe(201);
    const rawTokenV2 = String(rot1.body.data.referralToken);
    const tokenV2Id = String(rot1.body.data.tokenId);
    expect(rawTokenV2.startsWith('lg_ref_')).toBe(true);
    expect(rot1.body.data.versionNumber).toBe(2);

    // Verify DB NEVER stores rawTokenV2 plaintext!
    const dbTok = await db.query<{ token_hash: string; version_number: number }>(
      `SELECT token_hash, version_number FROM referral_tokens WHERE id = $1`,
      [tokenV2Id]
    );
    expect(dbTok.rows[0]?.token_hash).not.toBe(rawTokenV2);
    expect(dbTok.rows[0]?.token_hash.length).toBe(64); // SHA-256 hex

    // 3. Validate token: intended hospital (Riverview) succeeds
    const valOk = await request(app)
      .post(`/api/v1/referrals/${referralId}/tokens/validate`)
      .set('Cookie', riverview.cookies)
      .set('x-csrf-token', riverview.csrf)
      .send({ token: rawTokenV2 });
    expect(valOk.status).toBe(200);
    expect(valOk.body.data.valid).toBe(true);
    expect(valOk.body.data.versionNumber).toBe(2);

    // 4. Valid token presented by WRONG hospital (Northgate) -> 403 Forbidden!
    const valWrongHosp = await request(app)
      .post(`/api/v1/referrals/${referralId}/tokens/validate`)
      .set('Cookie', northgate.cookies)
      .set('x-csrf-token', northgate.csrf)
      .send({ token: rawTokenV2 });
    expect(valWrongHosp.status).toBe(403);

    // 5. Wrong/guessed token -> 401
    const valBad = await request(app)
      .post(`/api/v1/referrals/${referralId}/tokens/validate`)
      .set('Cookie', riverview.cookies)
      .set('x-csrf-token', riverview.csrf)
      .send({ token: 'lg_ref_definitely_invalid_guess_123456' });
    expect(valBad.status).toBe(401);

    // 6. Wrong hospital cannot accept referral (403)
    const ngAccept = await request(app)
      .post(`/api/v1/referrals/${referralId}/accept`)
      .set('Cookie', northgate.cookies)
      .set('x-csrf-token', northgate.csrf)
      .send({});
    expect(ngAccept.status).toBe(403);

    // 7. Optimistic concurrency check rejects outdated expectedVersion (409)
    const staleAccept = await request(app)
      .post(`/api/v1/referrals/${referralId}/accept`)
      .set('Cookie', riverview.cookies)
      .set('x-csrf-token', riverview.csrf)
      .send({ expectedVersion: 999 });
    expect(staleAccept.status).toBe(409);

    // 8. Revoke active token -> validation fails (401) AND acceptance blocked (409 REFERRAL_TOKEN_REVOKED)
    const revRes = await request(app)
      .post(`/api/v1/referrals/${referralId}/tokens/${tokenV2Id}/revoke`)
      .set('Cookie', dispatcher.cookies)
      .set('x-csrf-token', dispatcher.csrf)
      .send({ reason: 'Security revocation test prior to replacement' });
    expect(revRes.status).toBe(200);
    expect(revRes.body.data.tokenState).toBe('WITHDRAWN');

    const valAfterRev = await request(app)
      .post(`/api/v1/referrals/${referralId}/tokens/validate`)
      .set('Cookie', riverview.cookies)
      .set('x-csrf-token', riverview.csrf)
      .send({ token: rawTokenV2 });
    expect(valAfterRev.status).toBe(401);

    const acceptAfterRev = await request(app)
      .post(`/api/v1/referrals/${referralId}/accept`)
      .set('Cookie', riverview.cookies)
      .set('x-csrf-token', riverview.csrf)
      .send({});
    expect(acceptAfterRev.status).toBe(409);
    expect(acceptAfterRev.body.error?.code).toBe('REFERRAL_TOKEN_REVOKED');

    // 9. History preserves BOTH v1 (SUPERSEDED) and v2 (WITHDRAWN) with zero hashes leaked
    const hist2 = await request(app)
      .get(`/api/v1/referrals/${referralId}/tokens`)
      .set('Cookie', dispatcher.cookies);
    expect(hist2.status).toBe(200);
    expect(hist2.body.data.tokens.length).toBe(2);
    expect(hist2.body.data.tokens.map((t: { token_state: string }) => t.token_state).sort()).toEqual([
      'SUPERSEDED',
      'WITHDRAWN',
    ]);
    for (const row of hist2.body.data.tokens) {
      expect(row.token_hash).toBeUndefined();
    }

    // 10. Domain outbox events never contain rawTokenV2 or token_hash!
    const outboxRes = await db.query<{ payload: Record<string, unknown>; event_type: string }>(
      `SELECT event_type, payload FROM domain_outbox_events
       WHERE care_mission_id = $1 AND event_type IN ('referral.token.rotated', 'referral.token.revoked')`,
      [missionId]
    );
    expect(outboxRes.rows.length).toBe(2);
    for (const ev of outboxRes.rows) {
      const serialized = JSON.stringify(ev.payload);
      expect(serialized).not.toContain(rawTokenV2);
      expect(serialized).not.toContain(dbTok.rows[0]!.token_hash);
    }
  });
});
