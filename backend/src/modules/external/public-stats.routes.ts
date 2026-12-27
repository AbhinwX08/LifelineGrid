import { Router } from 'express';
import { AppError } from '../../common/errors/app-error.js';
import { sendSuccess } from '../../common/http/api-response.js';
import { createRateLimiter } from '../../common/middleware/rate-limit.js';
import { getDatabaseClient, type DatabaseClient } from '../../config/database.js';
import {
  getProviderCatalog,
  getPublicStatsOverview,
  getTricityWeather,
  refreshWhoGhoStats,
  refreshWorldBankStats,
  shouldAutoRefreshPublicStats,
} from './public-stats.service.js';

async function requireDb(): Promise<DatabaseClient> {
  const db = await getDatabaseClient();
  if (!db) {
    throw new AppError({
      statusCode: 503,
      code: 'DATABASE_UNAVAILABLE',
      message: 'Database is not configured.',
    });
  }
  return db;
}

const refreshLimiter = createRateLimiter({
  name: 'public-stats-refresh',
  windowMs: 60_000,
  limit: 6,
  message: {
    success: false,
    error: {
      code: 'RATE_LIMITED',
      message: 'Public statistics refresh is rate-limited. Please wait a minute.',
    },
  },
});

export const publicStatsRouter = Router();

// GET /api/v1/public-stats/providers — Transparent catalog of free APIs & status
publicStatsRouter.get('/providers', (_req, res) => {
  sendSuccess(res, 200, { providers: getProviderCatalog() });
});

// GET /api/v1/public-stats/overview — Real public statistics (auto-populates once if DB empty)
publicStatsRouter.get('/overview', async (req, res) => {
  const db = await requireDb();
  const countryCode = typeof req.query['country'] === 'string' ? req.query['country'] : 'IND';
  const provider = typeof req.query['provider'] === 'string' ? req.query['provider'] : undefined;

  if (req.query['autoFetch'] !== 'false' && (await shouldAutoRefreshPublicStats(db))) {
    await Promise.allSettled([refreshWorldBankStats(db), refreshWhoGhoStats(db)]);
  }

  const data = await getPublicStatsOverview(db, { countryCode, provider });
  sendSuccess(res, 200, {
    dataClassification: 'EXTERNAL_PUBLIC',
    disclaimer:
      'Real publicly sourced national statistics. Never represents individual LifelineGrid synthetic patients or real-time hospital bed availability.',
    ...data,
  });
});

// GET /api/v1/public-stats/weather — Live Open-Meteo Tricity context (TTL cached + fallback)
publicStatsRouter.get('/weather', async (req, res) => {
  const db = await requireDb();
  const forceRefresh = req.query['refresh'] === 'true';
  const locations = await getTricityWeather(db, { forceRefresh });
  sendSuccess(res, 200, {
    dataClassification: locations.some((l) => l.isStaleFallback)
      ? 'MIXED_EXTERNAL_AND_FALLBACK'
      : 'EXTERNAL_WEATHER',
    disclaimer:
      'Actual external weather context from Open-Meteo (CC BY 4.0). Does not represent real ambulance telemetry or traffic delay.',
    locations,
  });
});

const REFRESH_COOLDOWN_MS = 120_000;
let lastForcedRefreshAtMs = 0;

// POST /api/v1/public-stats/refresh — Centralized rate-limited & cooldown-debounced refresh
// (preserves previous valid rows on failure and prevents upstream API amplification)
publicStatsRouter.post('/refresh', refreshLimiter, async (_req, res) => {
  const db = await requireDb();
  const nowMs = Date.now();
  const elapsedMs = nowMs - lastForcedRefreshAtMs;
  if (lastForcedRefreshAtMs > 0 && elapsedMs < REFRESH_COOLDOWN_MS) {
    const retryAfterSeconds = Math.ceil((REFRESH_COOLDOWN_MS - elapsedMs) / 1000);
    sendSuccess(res, 200, {
      refreshed: false,
      reason: 'COOLDOWN_ACTIVE',
      retryAfterSeconds,
      lastRefreshedAt: new Date(lastForcedRefreshAtMs).toISOString(),
      providers: getProviderCatalog(),
    });
    return;
  }

  lastForcedRefreshAtMs = nowMs;
  const [wb, who, weather] = await Promise.all([
    refreshWorldBankStats(db),
    refreshWhoGhoStats(db),
    getTricityWeather(db, { forceRefresh: true }),
  ]);

  sendSuccess(res, 200, {
    refreshed: true,
    refreshedAt: new Date(nowMs).toISOString(),
    worldBank: wb,
    whoGho: who,
    openMeteoLocations: weather.length,
    openMeteoFallbacks: weather.filter((w) => w.isStaleFallback).length,
    providers: getProviderCatalog(),
  });
});
