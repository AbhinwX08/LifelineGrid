import crypto from 'node:crypto';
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
  evaluateHospitalEligibility,
  getHospitalRecommendationsForMission,
  HOSPITAL_RANKING_ALGORITHM_VERSION,
} from '../src/modules/referrals/hospital-matching.service.js';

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
  return { cookies: getCookies(res), csrf: res.body.data.csrfToken as string };
}

async function createMission(
  app: ReturnType<typeof createApp>,
  session: { cookies: string[]; csrf: string },
  label: string,
  lat = 12.9635,
  lng = 77.58
) {
  const res = await request(app)
    .post('/api/v1/missions')
    .set('Cookie', session.cookies)
    .set('X-CSRF-Token', session.csrf)
    .send({
      categoryCode: 'CARDIAC_EVENT',
      jurisdictionCode: 'IN-DEMO-01',
      source: 'DISPATCHER_ASSISTED',
      location: {
        locationLabel: label,
        landmarkDescription: 'Prompt 3 Selection Test Landmark',
        latitude: lat,
        longitude: lng,
        locationConfidence: 'HIGH',
        locationSource: 'DEVICE_GPS',
        isRuralArea: false,
      },
    });
  expect(res.status).toBe(201);
  return res.body.data.mission.id as string;
}

describe('Prompt 3 — Intelligent Hospital Selection, Capability Verification & Deterministic Ranking', () => {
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

  it('evaluates all structured eligibility gates deterministically (pure unit coverage)', () => {
    const nowMs = Date.parse('2026-12-27T05:00:00.000Z');
    const baseRow = {
      id: 'h-1',
      organization_id: 'o-1',
      facility_code: 'H-TEST',
      name: 'Test Tertiary',
      facility_type: 'TERTIARY_CENTER',
      jurisdiction_code: 'IN-DEMO-01',
      latitude: 12.97,
      longitude: 77.59,
      operating_status: 'OPERATIONAL',
      affordability_band: 'MODERATE',
      is_demo: true,
      passport_status: 'VERIFIED_CURRENT',
      passport_expiry: '2026-12-28T00:00:00.000Z',
      capabilities: [
        {
          code: 'CRITICAL_CARE',
          name: 'Critical Care',
          category: 'CRITICAL_CARE',
          state: 'VERIFIED_CURRENT',
          lastVerifiedAt: '2026-12-27T04:00:00.000Z',
          departmentActive: true,
        },
      ],
      departments: [{ code: 'EMERGENCY_ED', name: 'ED', isActive: true }],
      services: [{ code: 'EMERGENCY_INTAKE', name: 'Intake', status: 'AVAILABLE' }],
      active_staff_count: 3,
      active_physician_count: 1,
      latest_capacity_status: 'OPEN',
      latest_capacity_state: 'VERIFIED_CURRENT',
      latest_capacity_observed_at: '2026-12-27T04:50:00.000Z',
      latest_capacity_expires_at: '2026-12-27T08:00:00.000Z',
      latest_total_beds: 20,
      latest_available_beds: 6,
      latest_critical_care_beds: 2,
      existing_referral_status: null,
    };

    // 1. Suitable hospital passes with FRESH data
    const ok = evaluateHospitalEligibility(baseRow, {
      missionJurisdictionCode: 'IN-DEMO-01',
      requiredCapabilityCode: 'CRITICAL_CARE',
      requireIcu: true,
      requireSpecialistOnDuty: true,
      nowMs,
      ledgerPoolStatus: 'LEDGER_AVAILABLE',
      ledger: {
        configured: true,
        totalBeds: 10,
        reservedBeds: 2,
        occupiedBeds: 5,
        availableBeds: 3,
        icuTotalBeds: 4,
        icuReservedBeds: 1,
        icuOccupiedBeds: 1,
        icuAvailableBeds: 2,
        expiredReservationsCount: 0,
      },
    });
    expect(ok.eligibility.eligible).toBe(true);
    expect(ok.eligibility.dataFreshness).toBe('FRESH');
    expect(ok.eligibility.resourceAvailabilitySummary.bedLedgerStatus).toBe('LEDGER_ACTIVE');
    expect(ok.eligibility.resourceAvailabilitySummary.availableBeds).toBe(3);

    // 2. Multiple failures accumulated cleanly (closed + wrong jurisdiction + missing specialist + no ICU)
    const multiFail = evaluateHospitalEligibility(
      {
        ...baseRow,
        operating_status: 'CLOSED',
        jurisdiction_code: 'OTHER-JUR',
        active_physician_count: 0,
        capabilities: [
          {
            ...baseRow.capabilities[0]!,
            state: 'SUSPENDED_OUT_OF_SERVICE',
          },
        ],
      },
      {
        missionJurisdictionCode: 'IN-DEMO-01',
        requiredCapabilityCode: 'CRITICAL_CARE',
        requireIcu: true,
        requireSpecialistOnDuty: true,
        nowMs,
        ledgerPoolStatus: 'LEDGER_AVAILABLE',
        ledger: {
          configured: true,
          totalBeds: 4,
          reservedBeds: 4,
          occupiedBeds: 0,
          availableBeds: 0,
          icuTotalBeds: 2,
          icuReservedBeds: 2,
          icuOccupiedBeds: 0,
          icuAvailableBeds: 0,
          expiredReservationsCount: 1,
        },
      }
    );
    expect(multiFail.eligibility.eligible).toBe(false);
    expect(multiFail.eligibility.reasonCodes).toEqual(
      expect.arrayContaining([
        'OUTSIDE_JURISDICTION',
        'HOSPITAL_INACTIVE',
        'HOSPITAL_NOT_ACCEPTING_REFERRALS',
        'REQUIRED_FACILITY_UNAVAILABLE',
        'SPECIALIST_UNAVAILABLE',
        'BED_UNAVAILABLE',
        'RESOURCE_RESERVATION_CONFLICT',
        'ICU_UNAVAILABLE',
      ])
    );
    expect(multiFail.eligibility.resourceAvailabilitySummary.expiredReservationsCount).toBe(1);

    // 3. Stale & unverified capabilities require human review (never silently treated as verified)
    const stale = evaluateHospitalEligibility(
      {
        ...baseRow,
        capabilities: [
          {
            ...baseRow.capabilities[0]!,
            state: 'STALE',
            lastVerifiedAt: '2026-12-20T00:00:00.000Z',
          },
        ],
      },
      {
        missionJurisdictionCode: 'IN-DEMO-01',
        requiredCapabilityCode: 'CRITICAL_CARE',
        nowMs,
        ledgerPoolStatus: 'LEDGER_UNAVAILABLE',
        ledger: undefined,
      }
    );
    expect(stale.eligibility.reasonCodes).toContain('CAPABILITY_DATA_STALE');
    expect(stale.eligibility.requiresHumanReview).toBe(true);
    expect(stale.eligibility.resourceAvailabilitySummary.bedLedgerStatus).toBe('LEDGER_UNAVAILABLE');
  });

  it('ranks clinically suitable hospitals ahead of closer cheaper unsuitable hospitals, deterministically & without inventing costs', async () => {
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    // Place incident right next to Oakridge Clinic (LOW_COST, lacks CRITICAL_CARE!)
    const missionId = await createMission(app, disp, 'Near Oakridge Cardiac [P3]', 12.963, 77.579);

    const run1 = await getHospitalRecommendationsForMission(db, SEED_IDS.tenantDemo, missionId, {
      preferAffordability: true,
    });
    const run2 = await getHospitalRecommendationsForMission(db, SEED_IDS.tenantDemo, missionId, {
      preferAffordability: true,
    });

    expect(run1.algorithmVersion).toBe(HOSPITAL_RANKING_ALGORITHM_VERSION);
    // Deterministic ordering & scores
    expect(run1.hospitals.map((h) => [h.hospitalId, h.suitabilityScore, h.rankPosition])).toEqual(
      run2.hospitals.map((h) => [h.hospitalId, h.suitabilityScore, h.rankPosition])
    );

    const oak = run1.hospitals.find((h) => h.hospitalId === SEED_IDS.hospOakridge)!;
    const riverview = run1.hospitals.find((h) => h.hospitalId === SEED_IDS.hospRiverview)!;
    expect(oak.eligible).toBe(false);
    expect(oak.rankPosition).toBeNull();
    expect(oak.suitabilityScore).toBeNull();
    expect(oak.reasonCodes).toContain('REQUIRED_CAPABILITY_MISSING');
    expect(riverview.eligible).toBe(true);
    expect(riverview.rankPosition).not.toBeNull();
    expect(riverview.rankingExplanation).toMatch(/after clinical suitability/i);

    // Recommendation call must NEVER create a referral or mark any hospital ACCEPTED
    const refs = await db.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM referral_requests WHERE care_mission_id = $1`,
      [missionId]
    );
    expect(Number(refs.rows[0]!.cnt)).toBe(0);
  });

  it('integrates atomic bed ledger (reserved bed excluded, expired reservation surfaced) and handles missing cost neutrally', async () => {
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const missionId = await createMission(app, disp, 'Bed Ledger Check [P3]');

    const deptRes = await db.query<{ id: string }>(
      `SELECT id FROM hospital_departments WHERE hospital_id = $1 LIMIT 1`,
      [SEED_IDS.hospCity]
    );
    const deptId = deptRes.rows[0]!.id;
    const ledgerId = crypto.randomUUID();
    await db.query(
      `INSERT INTO hospital_bed_ledger (
         id, tenant_id, hospital_id, department_id, bed_category, total_beds, reserved_beds, occupied_beds, is_synthetic
       ) VALUES ($1,$2,$3,$4,'ICU',1,1,0,TRUE)
       ON CONFLICT (hospital_id, department_id, bed_category)
       DO UPDATE SET total_beds = 1, reserved_beds = 1, occupied_beds = 0`,
      [ledgerId, SEED_IDS.tenantDemo, SEED_IDS.hospCity, deptId]
    );
    const activeLedger = await db.query<{ id: string }>(
      `SELECT id FROM hospital_bed_ledger WHERE hospital_id = $1 AND department_id = $2 AND bed_category = 'ICU'`,
      [SEED_IDS.hospCity, deptId]
    );
    await db.query(
      `INSERT INTO hospital_bed_reservations (
         tenant_id, ledger_id, hospital_id, department_id, bed_category, status, reserved_at, expires_at
       ) VALUES ($1,$2,$3,$4,'ICU','RESERVED',$6,$5)`,
      [
        SEED_IDS.tenantDemo,
        activeLedger.rows[0]!.id,
        SEED_IDS.hospCity,
        deptId,
        new Date(Date.now() - 10 * 60_000).toISOString(),
        new Date(Date.now() - 20 * 60_000).toISOString(),
      ]
    );

    const rec = await getHospitalRecommendationsForMission(db, SEED_IDS.tenantDemo, missionId, {
      requireIcu: true,
    });
    const city = rec.hospitals.find((h) => h.hospitalId === SEED_IDS.hospCity)!;
    expect(city.resourceAvailabilitySummary.bedLedgerStatus).toBe('LEDGER_ACTIVE');
    expect(city.resourceAvailabilitySummary.availableBeds).toBe(0);
    expect(city.resourceAvailabilitySummary.reservedBeds).toBe(1);
    expect(city.resourceAvailabilitySummary.expiredReservationsCount).toBeGreaterThanOrEqual(1);
    expect(city.eligible).toBe(false);
    expect(city.reasonCodes).toEqual(
      expect.arrayContaining(['BED_UNAVAILABLE', 'RESOURCE_RESERVATION_CONFLICT', 'ICU_UNAVAILABLE'])
    );

    // Clear affordability_band temporarily on City to verify missing cost is NEVER treated as zero
    await db.query(`UPDATE hospitals SET affordability_band = NULL WHERE id = $1`, [
      SEED_IDS.hospCity,
    ]);
    const recNullCost = await getHospitalRecommendationsForMission(
      db,
      SEED_IDS.tenantDemo,
      missionId
    );
    const cityNull = recNullCost.hospitals.find((h) => h.hospitalId === SEED_IDS.hospCity)!;
    expect(cityNull.costDataStatus).toBe('UNAVAILABLE');
    expect(cityNull.costNote).toMatch(/never zero/i);
  });

  it('supports capability self-report, admin verification with audit + outbox, dynamic reevaluation & enforces RBAC', async () => {
    const disp = await loginAs(app, 'dispatch.maya@demo.lifeline.test');
    const riverview = await loginAs(app, 'ed.riverview@demo.lifeline.test');
    const admin = await loginAs(app, 'admin@demo.lifeline.test');
    const patient = await loginAs(app, 'patient.kiran@demo.lifeline.test');
    const missionId = await createMission(app, disp, 'Dynamic Reeval [P3]');

    // Hospital self-report CANNOT self-stamp VERIFIED_CURRENT
    const selfVerify = await request(app)
      .post('/api/v1/hospitals/me/capabilities')
      .set('Cookie', riverview.cookies)
      .set('X-CSRF-Token', riverview.csrf)
      .send({ capabilityCode: 'CRITICAL_CARE', verificationState: 'VERIFIED_CURRENT' });
    expect(selfVerify.status).toBe(400);

    // Patient cannot read recommendations or trigger reevaluation
    expect(
      (
        await request(app)
          .get(`/api/v1/missions/${missionId}/hospitals/recommendations`)
          .set('Cookie', patient.cookies)
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .post(`/api/v1/missions/${missionId}/hospitals/recommendations/reevaluate`)
          .set('Cookie', patient.cookies)
          .set('X-CSRF-Token', patient.csrf)
          .send({})
      ).status
    ).toBe(403);

    // Hospital marks CRITICAL_CARE temporarily out of service
    const outRes = await request(app)
      .post('/api/v1/hospitals/me/capabilities')
      .set('Cookie', riverview.cookies)
      .set('X-CSRF-Token', riverview.csrf)
      .send({
        capabilityCode: 'CRITICAL_CARE',
        verificationState: 'SUSPENDED_OUT_OF_SERVICE',
        reason: 'ICU monitor bank undergoing maintenance.',
      });
    expect(outRes.status).toBe(200);

    // Dispatcher triggers manual audited reevaluation -> Riverview is now EXCLUDED
    const reeval1 = await request(app)
      .post(`/api/v1/missions/${missionId}/hospitals/recommendations/reevaluate`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ reason: 'Capability maintenance notice received' });
    expect(reeval1.status).toBe(200);
    const rvAfterOut = (reeval1.body.data.hospitals as Array<any>).find(
      (h) => h.hospitalId === SEED_IDS.hospRiverview
    );
    expect(rvAfterOut.eligible).toBe(false);
    expect(rvAfterOut.reasonCodes).toContain('REQUIRED_FACILITY_UNAVAILABLE');

    // Audit event recorded for reevaluation
    const auditRes = await db.query<{ action: string }>(
      `SELECT action FROM audit_events WHERE entity_id = $1 AND action = 'HOSPITAL_RECOMMENDATION_EVALUATED'`,
      [missionId]
    );
    expect(auditRes.rows.length).toBeGreaterThanOrEqual(1);

    // Hospital user CANNOT call ADMIN verify endpoint
    expect(
      (
        await request(app)
          .post(`/api/v1/admin/hospitals/${SEED_IDS.hospRiverview}/capabilities/CRITICAL_CARE/verify`)
          .set('Cookie', riverview.cookies)
          .set('X-CSRF-Token', riverview.csrf)
          .send({
            verificationState: 'VERIFIED_CURRENT',
            evidenceReference: 'FAKE-SELF-REF',
          })
      ).status
    ).toBe(403);

    // ADMIN verifies capability with provenance reference -> Riverview eligible again!
    const verifyRes = await request(app)
      .post(`/api/v1/admin/hospitals/${SEED_IDS.hospRiverview}/capabilities/CRITICAL_CARE/verify`)
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrf)
      .send({
        verificationState: 'VERIFIED_CURRENT',
        evidenceReference: 'EV-DEMO-P3-001',
        reason: 'Maintenance verified complete.',
      });
    expect(verifyRes.status).toBe(200);

    const reeval2 = await request(app)
      .post(`/api/v1/missions/${missionId}/hospitals/recommendations/reevaluate`)
      .set('Cookie', disp.cookies)
      .set('X-CSRF-Token', disp.csrf)
      .send({ reason: 'Post-verification check' });
    expect(reeval2.status).toBe(200);
    const rvRestored = (reeval2.body.data.hospitals as Array<any>).find(
      (h) => h.hospitalId === SEED_IDS.hospRiverview
    );
    expect(rvRestored.eligible).toBe(true);

    // Hospital capabilities view works cleanly for logged-in hospital
    const viewRes = await request(app)
      .get('/api/v1/hospitals/me/capabilities')
      .set('Cookie', riverview.cookies);
    expect(viewRes.status).toBe(200);
    expect(Array.isArray(viewRes.body.data.capabilities)).toBe(true);

    // Canonical domain outbox event recorded with real monotonic sequence ID
    const evRes = await db.query<{ id: string }>(
      `SELECT id::text FROM domain_outbox_events WHERE event_type = 'hospital.capacity.updated' ORDER BY id DESC LIMIT 5`
    );
    expect(evRes.rows.length).toBeGreaterThanOrEqual(2);
    expect(BigInt(evRes.rows[0]!.id)).toBeGreaterThan(0n);

    // Cross-tenant isolation: evaluating a mission under a different tenantId returns Not Found
    await expect(
      getHospitalRecommendationsForMission(db, crypto.randomUUID(), missionId)
    ).rejects.toThrow(/not found/i);
  });
});
