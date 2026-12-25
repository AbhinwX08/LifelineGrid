import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createInMemoryPGliteClient, type DatabaseClient } from '../src/config/database.js';
import { runMigrations } from '../src/db/migrations.js';
import { runSeeds } from '../src/db/seed.js';
import { seedTricityDataset } from '../src/db/seed-tricity-dataset.js';
import { SEED_IDS } from '../src/db/seed-ids.js';
import {
  getAdminOverview,
  getOperationalAnalytics,
  searchAuditEvents,
} from '../src/modules/admin/admin-governance.service.js';
import { computeDistrictCoverage } from '../src/modules/allocation/coverage-guard.service.js';

describe('Pre-Prompt 11: Tricity Extended Dataset Integrity & Performance Audit', () => {
  let db: DatabaseClient;

  beforeAll(async () => {
    db = createInMemoryPGliteClient();
    await runMigrations(db);
    await runSeeds(db);
    await db.withTransaction((tx) => seedTricityDataset(tx));
    // Run twice to prove strict idempotency!
    await db.withTransaction((tx) => seedTricityDataset(tx));
  });

  afterAll(async () => {
    await db.close();
  });

  it('builds a realistic, idempotent multi-district Tricity relational dataset with zero plaintext tokens', async () => {
    const counts = await db.query<{
      orgs: string;
      hospitals: string;
      ambulances: string;
      zones: string;
      missions: string;
      referrals: string;
      family_reqs: string;
      events: string;
      bad_tokens: string;
    }>(`
      SELECT
        (SELECT COUNT(*)::text FROM organizations) AS orgs,
        (SELECT COUNT(*)::text FROM hospitals) AS hospitals,
        (SELECT COUNT(*)::text FROM ambulances) AS ambulances,
        (SELECT COUNT(*)::text FROM ambulance_service_zones) AS zones,
        (SELECT COUNT(*)::text FROM care_missions) AS missions,
        (SELECT COUNT(*)::text FROM referral_requests) AS referrals,
        (SELECT COUNT(*)::text FROM family_referral_requests) AS family_reqs,
        (SELECT COUNT(*)::text FROM mission_events) AS events,
        (SELECT COUNT(*)::text FROM referral_tokens WHERE token_hash !~ '^[a-f0-9]{64}$') AS bad_tokens
    `);

    const c = counts.rows[0]!;
    expect(Number(c.orgs)).toBe(24); // 10 core + 5 ops/coord + 9 hospital orgs
    expect(Number(c.hospitals)).toBe(15); // 6 core + 9 Tricity
    expect(Number(c.ambulances)).toBe(36); // 9 core + 27 Tricity
    expect(Number(c.zones)).toBe(6); // 3 core + 3 Tricity
    expect(Number(c.missions)).toBe(110); // 5 core + 105 Tricity
    expect(Number(c.referrals)).toBe(92); // 2 core + 90 Tricity
    expect(Number(c.family_reqs)).toBe(10);
    expect(Number(c.events)).toBeGreaterThanOrEqual(210);
    expect(Number(c.bad_tokens)).toBe(0); // ZERO plaintext referral tokens!
  });

  it('verifies zero orphaned foreign keys and measures query timings under load', async () => {
    const orphanRefs = await db.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt
       FROM referral_requests rr
       LEFT JOIN hospitals h ON h.id = rr.receiving_hospital_id
       WHERE rr.receiving_hospital_id IS NOT NULL AND h.id IS NULL`
    );
    expect(Number(orphanRefs.rows[0]?.cnt)).toBe(0);

    const t0 = performance.now();
    const overview = await getAdminOverview(db, SEED_IDS.tenantDemo);
    const tOverview = Math.round(performance.now() - t0);

    const t1 = performance.now();
    const analytics = await getOperationalAnalytics(db, SEED_IDS.tenantDemo);
    const tAnalytics = Math.round(performance.now() - t1);

    const t2 = performance.now();
    const coverage = await computeDistrictCoverage(db, SEED_IDS.tenantDemo);
    const tCoverage = Math.round(performance.now() - t2);

    const t3 = performance.now();
    await searchAuditEvents(db, SEED_IDS.tenantDemo, { limit: 50 });
    const tAudit = Math.round(performance.now() - t3);

    expect(overview.missions.total).toBe(110);
    expect(overview.resources.registered).toBe(36);
    expect(analytics.referrals.sampleSize).toBe(92);
    expect(coverage.length).toBe(6);

    // Log measured timings for transparent reporting
    console.log(
      JSON.stringify({
        datasetBenchmarkMs: {
          adminOverview: tOverview,
          operationalAnalytics: tAnalytics,
          districtCoverage: tCoverage,
          auditSearch: tAudit,
        },
      })
    );

    expect(tOverview).toBeLessThan(2000);
    expect(tAnalytics).toBeLessThan(2000);
    expect(tCoverage).toBeLessThan(2000);
    expect(tAudit).toBeLessThan(2000);
  });
});
