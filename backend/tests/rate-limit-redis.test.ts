import express from 'express';
import type { IncrementResponse, Store } from 'express-rate-limit';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import {
  ResilientRateLimitStore,
  buildRateLimitPrefix,
  createRateLimiter,
} from '../src/common/middleware/rate-limit.js';
import { loadEnv } from '../src/config/env.js';
import { LOG_REDACT_PATHS } from '../src/config/logger.js';
import {
  closeRedisClient,
  getRateLimitStorageHealth,
  sanitizeRedisErrorMessage,
} from '../src/config/redis.js';

function createCountingStore(windowMs: number) {
  const counts = new Map<string, { totalHits: number; resetTime: Date }>();
  let failNext = false;

  const store: Store = {
    async init() {},
    async increment(key: string): Promise<IncrementResponse> {
      if (failNext) {
        throw new Error('READONLY rediss://user:supersecret@redis.internal:6380/0 connection lost');
      }
      const existing = counts.get(key);
      const now = Date.now();
      if (!existing || existing.resetTime.getTime() <= now) {
        const entry = { totalHits: 1, resetTime: new Date(now + windowMs) };
        counts.set(key, entry);
        return { ...entry };
      }
      existing.totalHits += 1;
      return { ...existing };
    },
    async decrement(key: string) {
      const existing = counts.get(key);
      if (existing && existing.totalHits > 0) existing.totalHits -= 1;
    },
    async resetKey(key: string) {
      counts.delete(key);
    },
  };

  return {
    store,
    setFail(next: boolean) {
      failNext = next;
    },
    getHits(key: string) {
      return counts.get(key)?.totalHits ?? 0;
    },
  };
}

describe('LG-005: Redis-backed rate limiting with safe in-memory fallback', () => {
  it('accepts absent or valid REDIS_URL and rejects malformed URLs without leaking secrets', () => {
    const absent = loadEnv({ NODE_ENV: 'development', REDIS_URL: '' });
    expect(absent.REDIS_URL).toBe('');
    expect(absent.RATE_LIMIT_KEY_PREFIX).toBe('lifeline-grid');

    const validPlain = loadEnv({ NODE_ENV: 'development', REDIS_URL: 'redis://127.0.0.1:6379' });
    expect(validPlain.REDIS_URL).toBe('redis://127.0.0.1:6379');

    const validTls = loadEnv({
      NODE_ENV: 'development',
      REDIS_URL: 'rediss://default:secret@redis.internal:6380/0',
    });
    expect(validTls.REDIS_URL).toContain('rediss://');

    const secretToken = 'ULTRA_SECRET_REDIS_PASS_999';
    let thrownMessage = '';
    try {
      loadEnv({
        NODE_ENV: 'development',
        REDIS_URL: `http://admin:${secretToken}@bad-host:6379`,
      });
    } catch (err) {
      thrownMessage = err instanceof Error ? err.message : String(err);
    }
    expect(thrownMessage).toContain('REDIS_URL');
    expect(thrownMessage).not.toContain(secretToken);

    expect(() =>
      loadEnv({ NODE_ENV: 'development', RATE_LIMIT_KEY_PREFIX: 'bad prefix!' })
    ).toThrow(/RATE_LIMIT_KEY_PREFIX/i);
  });

  it('redacts Redis URLs and credentials from error strings and Pino config', () => {
    expect(LOG_REDACT_PATHS).toEqual(
      expect.arrayContaining(['redisUrl', 'REDIS_URL', '*.redisUrl', '*.REDIS_URL'])
    );
    const sanitized = sanitizeRedisErrorMessage(
      new Error('Failed connecting to rediss://app:mySecretPass@cache.internal:6380/2?ssl=true')
    );
    expect(sanitized).toContain('[REDIS_URL_REDACTED]');
    expect(sanitized).not.toContain('mySecretPass');
    expect(sanitized).not.toContain('cache.internal');
  });

  it('builds distinct namespaces per environment and limiter policy', () => {
    const devApi = buildRateLimitPrefix('api', 'development', 'lifeline-grid');
    const prodApi = buildRateLimitPrefix('api', 'production', 'lifeline-grid');
    const devIntake = buildRateLimitPrefix('public-intake', 'development', 'lifeline-grid');
    const devFamily = buildRateLimitPrefix('public-family', 'development', 'lifeline-grid');

    expect(new Set([devApi, prodApi, devIntake, devFamily]).size).toBe(4);
    expect(devApi).toBe('lifeline-grid:development:api:');
  });

  it('reports rate-limit storage truthfully based on whether REDIS_URL is configured', async () => {
    const hasRedis = Boolean(process.env['REDIS_URL']);
    const health = getRateLimitStorageHealth();
    expect(health.redisConfigured).toBe(hasRedis);
    if (hasRedis) {
      expect(['redis', 'degraded']).toContain(health.store);
    } else {
      expect(health.store).toBe('memory');
      expect(health.redisConnected).toBe(false);
      expect(health.sharedAcrossInstances).toBe(false);
    }

    const app = createApp();
    const readyRes = await request(app).get('/api/v1/health/ready');
    expect(readyRes.status).toBe(200);
    if (hasRedis) {
      expect(['redis', 'degraded']).toContain(readyRes.body.data.rateLimiting.store);
    } else {
      expect(readyRes.body.data.rateLimiting.store).toBe('memory');
      expect(readyRes.body.data.rateLimiting.sharedAcrossInstances).toBe(false);
    }
    expect(JSON.stringify(readyRes.body)).not.toContain('redis://');
    expect(JSON.stringify(readyRes.body)).not.toContain('rediss://');

    await closeRedisClient();
  });

  it('falls back to MemoryStore during Redis outage without allowing unlimited requests, then recovers', async () => {
    let redisReady = true;
    const fakeRedis = createCountingStore(60_000);
    const onRedisError = vi.fn();

    const resilient = new ResilientRateLimitStore({
      prefix: 'test:outage:',
      redisStore: fakeRedis.store,
      isRedisReadyFn: () => redisReady,
      onRedisError,
    });
    await resilient.init({ windowMs: 60_000 } as never);

    // 1. Healthy Redis path
    const r1 = await resilient.increment('client-1');
    expect(r1.totalHits).toBe(1);
    expect(resilient.getLastMode()).toBe('redis');

    // 2. Redis throws mid-flight -> degrades cleanly to MemoryStore
    fakeRedis.setFail(true);
    const r2 = await resilient.increment('client-1');
    expect(r2.totalHits).toBe(1);
    expect(resilient.getLastMode()).toBe('memory');
    expect(onRedisError).toHaveBeenCalledTimes(1);

    // Second hit during outage still increments local memory counter (never unlimited!)
    const r3 = await resilient.increment('client-1');
    expect(r3.totalHits).toBe(2);
    expect(resilient.getLastMode()).toBe('memory');

    // 3. Redis unavailable flag -> stays on MemoryStore
    redisReady = false;
    const r4 = await resilient.increment('client-1');
    expect(r4.totalHits).toBe(3);
    expect(resilient.getLastMode()).toBe('memory');

    // 4. Redis recovers -> resumes shared Redis store
    fakeRedis.setFail(false);
    redisReady = true;
    const r5 = await resilient.increment('client-1');
    expect(r5.totalHits).toBe(2);
    expect(resilient.getLastMode()).toBe('redis');

    resilient.shutdown();
  });

  it('enforces draft-8 headers, HTTP 429, namespace isolation, and ignores spoofed X-Forwarded-For when TRUST_PROXY=0', async () => {
    const app = express();
    app.use(
      '/a',
      createRateLimiter({
        name: 'test-ns-a',
        windowMs: 60_000,
        limit: 2,
        redisStoreOverride: null,
        message: { success: false, error: { code: 'RATE_LIMITED', message: 'Limited A' } },
      })
    );
    app.use(
      '/b',
      createRateLimiter({
        name: 'test-ns-b',
        windowMs: 60_000,
        limit: 2,
        redisStoreOverride: null,
      })
    );
    app.get('/a', (_req, res) => res.json({ ok: 'a' }));
    app.get('/b', (_req, res) => res.json({ ok: 'b' }));

    const r1 = await request(app).get('/a').set('X-Forwarded-For', '203.0.113.10');
    expect(r1.status).toBe(200);
    expect(r1.headers['ratelimit']).toBeTruthy();
    expect(r1.headers['x-ratelimit-limit']).toBeUndefined();

    // Changing X-Forwarded-For must NOT reset the counter when trust proxy is disabled (0)
    const r2 = await request(app).get('/a').set('X-Forwarded-For', '203.0.113.11');
    expect(r2.status).toBe(200);

    const r3 = await request(app).get('/a').set('X-Forwarded-For', '203.0.113.12');
    expect(r3.status).toBe(429);
    expect(r3.body.error.code).toBe('RATE_LIMITED');

    // Unrelated limiter namespace /b is unaffected
    const b1 = await request(app).get('/b');
    expect(b1.status).toBe(200);
  });

  it('shares counters across two separate Express app instances when backed by a common store adapter (contract test, NOT real Redis server)', async () => {
    const shared = createCountingStore(60_000);
    const makeInstance = () => {
      const app = express();
      app.use(
        createRateLimiter({
          name: 'shared-contract',
          windowMs: 60_000,
          limit: 2,
          redisStoreOverride: shared.store,
          isRedisReadyFn: () => true,
        })
      );
      app.get('/ping', (_req, res) => res.json({ ok: true }));
      return app;
    };

    const instanceA = makeInstance();
    const instanceB = makeInstance();

    expect((await request(instanceA).get('/ping')).status).toBe(200); // 1/2
    expect((await request(instanceB).get('/ping')).status).toBe(200); // 2/2
    expect((await request(instanceA).get('/ping')).status).toBe(429); // blocked across both
    expect((await request(instanceB).get('/ping')).status).toBe(429);
  });
});
