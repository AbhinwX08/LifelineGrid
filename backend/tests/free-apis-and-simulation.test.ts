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
import {
  computeYoyChangePct,
  getPublicStatsOverview,
  getTricityWeather,
  refreshWhoGhoStats,
  refreshWorldBankStats,
} from '../src/modules/external/public-stats.service.js';
import { createOsrmRoutingProvider } from '../src/modules/allocation/routing-provider.js';
import {
  generateVitalSample,
  VITAL_SCENARIOS,
} from '../src/modules/simulation/vitals-engine.js';
import {
  createSimulationRun,
  stepSimulationRun,
  stopAllSimulationTimers,
} from '../src/modules/simulation/simulation.service.js';

const DEMO_PASSWORD = process.env['DEMO_SEED_PASSWORD'] || 'LifelineDemo!2026';

describe('Free API Integrations, Public Statistics, OSRM Routing & Vital Simulation', () => {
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
    stopAllSimulationTimers();
    await closeDatabasePool();
  });

  it('computes YoY change accurately and handles zero denominators and nulls', () => {
    expect(computeYoyChangePct(110, 100)).toBe(10);
    expect(computeYoyChangePct(90, 100)).toBe(-10);
    expect(computeYoyChangePct(50, 0)).toBeNull();
    expect(computeYoyChangePct(null, 100)).toBeNull();
    expect(computeYoyChangePct(100, null)).toBeNull();
  });

  it('normalizes World Bank & WHO GHO responses, preserves nulls, and retains prior valid data on outage', async () => {
    const wbMock = async () => [
      { page: 1, lastupdated: '2026-12-16' },
      [
        { indicator: { id: 'SP.POP.TOTL', value: 'Population, total' }, country: { id: 'IN', value: 'India' }, countryiso3code: 'IND', date: '2023', value: 1400000000 },
        { indicator: { id: 'SP.POP.TOTL', value: 'Population, total' }, country: { id: 'IN', value: 'India' }, countryiso3code: 'IND', date: '2024', value: 1414000000 },
        { indicator: { id: 'SP.POP.TOTL', value: 'Population, total' }, country: { id: 'IN', value: 'India' }, countryiso3code: 'IND', date: '2025', value: null },
      ],
    ];
    const whoMock = async () => ({
      value: [
        { IndicatorCode: 'RS_198', SpatialDim: 'IND', TimeDim: 2021, NumericValue: 15.6, Dim1: 'SEX_BTSX' },
      ],
    });

    const wbRes = await refreshWorldBankStats(db, wbMock);
    expect(wbRes.fetched).toBeGreaterThan(0);
    expect(wbRes.failed).toEqual([]);

    const whoRes = await refreshWhoGhoStats(db, whoMock);
    expect(whoRes.fetched).toBeGreaterThan(0);
    expect(whoRes.failed).toEqual([]);

    // Simulate upstream outage — previous valid records must remain intact!
    const outageRes = await refreshWorldBankStats(db, async () => {
      throw new Error('Upstream HTTP 503');
    });
    expect(outageRes.failed.length).toBeGreaterThan(0);

    const ov = await getPublicStatsOverview(db, { countryCode: 'IND' });
    const popSeries = ov.series['WORLD_BANK:SP.POP.TOTL'] ?? [];
    expect(popSeries.length).toBe(3);
    expect(popSeries.find((r) => r.reportingYear === 2024)?.yoyChangePct).toBe(1);
    expect(popSeries.find((r) => r.reportingYear === 2025)?.value).toBeNull(); // never zeroed!
    expect(popSeries[0]!.dataClassification).toBe('EXTERNAL_PUBLIC');
  });

  it('caches Open-Meteo responses and returns explicit FALLBACK stale data during outage', async () => {
    const okWx = async () => ({
      latitude: 30.7333,
      longitude: 76.7794,
      timezone: 'Asia/Kolkata',
      elevation: 343,
      current: {
        time: '2026-12-27T09:00',
        temperature_2m: 14.5,
        relative_humidity_2m: 68,
        precipitation: 0,
        wind_speed_10m: 7.2,
        weather_code: 2,
      },
    });
    const first = await getTricityWeather(db, { forceRefresh: true, fetchFn: okWx });
    expect(first.length).toBe(3);
    expect(first[0]!.dataClassification).toBe('EXTERNAL_WEATHER');
    expect(first[0]!.isStaleFallback).toBe(false);

    // Outage on forceRefresh falls back to last known valid record with explicit FALLBACK tag
    const fallback = await getTricityWeather(db, {
      forceRefresh: true,
      fetchFn: async () => {
        throw new Error('timeout');
      },
    });
    expect(fallback.length).toBe(3);
    expect(fallback[0]!.dataClassification).toBe('FALLBACK');
    expect(fallback[0]!.isStaleFallback).toBe(true);
    expect(fallback[0]!.temperatureC).toBe(14.5);
  });

  it('uses OSRM road geometry when available and falls back explicitly on failure', async () => {
    const okOsrm = createOsrmRoutingProvider('https://osrm.example.test', async () => ({
      ok: true,
      json: async () => ({
        code: 'Ok',
        routes: [
          {
            distance: 7640,
            duration: 540,
            geometry: {
              type: 'LineString',
              coordinates: [
                [76.774, 30.748],
                [76.745, 30.738],
                [76.716, 30.728],
              ],
            },
          },
        ],
      }),
    }) as Response);

    const okRoute = await okOsrm.calculate({
      originLat: 30.748,
      originLng: 76.774,
      destLat: 30.728,
      destLng: 76.716,
    });
    expect(okRoute.providerName).toBe('OSRM');
    expect(okRoute.dataClassification).toBe('EXTERNAL_GEOGRAPHICAL');
    expect(okRoute.distanceBasis).toBe('ROAD_NETWORK_OSRM');
    expect(okRoute.distanceMeters).toBe(7640);
    expect(okRoute.geometry?.coordinates.length).toBe(3);

    const brokenOsrm = createOsrmRoutingProvider('https://broken.osrm.test', async () => {
      throw new Error('ECONNREFUSED');
    });
    const fbRoute = await brokenOsrm.calculate({
      originLat: 30.75,
      originLng: 76.79,
      destLat: 30.71,
      destLng: 76.72,
    });
    expect(fbRoute.providerName).toBe('SIMULATED_HAVERSINE_FALLBACK');
    expect(fbRoute.dataClassification).toBe('FALLBACK');
    expect(fbRoute.isSimulated).toBe(true);
  });

  it('generates deterministic vitals across all 15 scenarios including sensor anomalies', () => {
    expect(VITAL_SCENARIOS.length).toBe(15);

    const a = generateVitalSample({
      scenarioCode: 'acute_cardiac_deterioration',
      seed: 12345,
      tickNumber: 12,
      maxTicks: 24,
    });
    const b = generateVitalSample({
      scenarioCode: 'acute_cardiac_deterioration',
      seed: 12345,
      tickNumber: 12,
      maxTicks: 24,
    });
    expect(a).toEqual(b); // Strictly deterministic
    expect(a.ecgWaveform.length).toBe(40);
    expect(a.alertFlag).toBe(true);

    expect(
      generateVitalSample({ scenarioCode: 'false_sensor_spike', seed: 1, tickNumber: 2, maxTicks: 18 })
        .qualityStatus
    ).toBe('OUT_OF_RANGE_ARTIFACT');
    expect(
      generateVitalSample({ scenarioCode: 'missing_sensor_data', seed: 1, tickNumber: 1, maxTicks: 18 })
        .heartRateBpm
    ).toBeNull();
    expect(
      generateVitalSample({ scenarioCode: 'device_disconnection', seed: 1, tickNumber: 8, maxTicks: 18 })
        .qualityStatus
    ).toBe('DISCONNECTED');
    expect(
      generateVitalSample({ scenarioCode: 'delayed_transmission', seed: 1, tickNumber: 3, maxTicks: 18 })
        .qualityStatus
    ).toBe('DELAYED');
    expect(
      generateVitalSample({ scenarioCode: 'conflicting_measurements', seed: 1, tickNumber: 1, maxTicks: 18 })
        .qualityStatus
    ).toBe('CONFLICTING');
  });

  it('runs a persisted simulation step end-to-end and enforces RBAC on /routing, /tracking, and /simulation', async () => {
    const admin = request.agent(app);
    await admin.post('/api/v1/auth/login').send({ email: 'admin@demo.lifeline.test', password: DEMO_PASSWORD });
    const pat = request.agent(app);
    await pat.post('/api/v1/auth/login').send({ email: 'patient.kiran@demo.lifeline.test', password: DEMO_PASSWORD });

    // Patient blocked from privileged routing/tracking/simulation creation
    expect((await pat.post('/api/v1/simulation/runs').send({ scenarioCode: 'stable' })).status).toBe(403);
    expect((await pat.get('/api/v1/tracking/ambulances')).status).toBe(403);
    expect((await pat.get('/api/v1/routing/status')).status).toBe(403);

    // Admin allowed on routing status & tracking
    expect((await admin.get('/api/v1/routing/status')).status).toBe(200);
    expect((await admin.get('/api/v1/tracking/ambulances')).status).toBe(200);

    // Step mode simulation persists vitals, GPS history, and domain_outbox_events atomically
    const run = await createSimulationRun(db, {
      tenantId: (await db.query<{ id: string }>(`SELECT id FROM tenants LIMIT 1`)).rows[0]!.id,
      scenarioCode: 'acute_cardiac_deterioration',
      speedMode: 'STEP',
      seed: 99,
      maxTicks: 10,
    });
    const stepped = await stepSimulationRun(db, run.id, run.tenant_id);
    expect(stepped?.run.current_tick).toBe(1);
    expect(stepped?.vital.deviceId).toMatch(/^SIM-MON-/);

    // Patient blocked from reading arbitrary tenant simulation vitals (LG-R01)
    expect((await pat.get(`/api/v1/simulation/runs/${run.id}/vitals`)).status).toBe(403);
    // Admin allowed to read simulation vitals
    expect((await admin.get(`/api/v1/simulation/runs/${run.id}/vitals`)).status).toBe(200);

    const outboxCnt = await db.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM domain_outbox_events WHERE event_type IN ('simulation.started','patient.vitals.updated')`
    );
    expect(Number(outboxCnt.rows[0]?.cnt)).toBeGreaterThanOrEqual(2);
  });
});
