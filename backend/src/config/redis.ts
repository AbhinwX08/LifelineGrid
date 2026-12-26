import { createClient, type RedisClientType } from 'redis';
import type { RedisReply } from 'rate-limit-redis';
import { env } from './env.js';
import { logger } from './logger.js';

export interface RateLimitStorageHealth {
  store: 'redis' | 'memory' | 'degraded';
  redisConfigured: boolean;
  redisConnected: boolean;
  sharedAcrossInstances: boolean;
  keyPrefix: string;
  message: string;
}

const LOG_COOLDOWN_MS = 30_000;
const lastLogTimestamps = new Map<string, number>();

function logThrottled(
  level: 'warn' | 'info',
  eventKey: string,
  payload: Record<string, unknown>,
  message: string
): void {
  const now = Date.now();
  const prev = lastLogTimestamps.get(eventKey) ?? 0;
  if (now - prev < LOG_COOLDOWN_MS) return;
  lastLogTimestamps.set(eventKey, now);
  if (level === 'warn') {
    logger.warn(payload, message);
  } else {
    logger.info(payload, message);
  }
}

/**
 * Strips any redis:// or rediss:// URL (including embedded credentials/query params)
 * before emitting error strings in logs or diagnostics.
 */
export function sanitizeRedisErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? 'Unknown Redis error');
  return raw.replace(/rediss?:\/\/[^\s"'<>]+/gi, '[REDIS_URL_REDACTED]');
}

let sharedClient: RedisClientType | null = null;
let initialized = false;
let hasConnectedOnce = false;
let manuallyDegraded = false;
let connectingPromise: Promise<void> | null = null;

export function isRedisConfigured(): boolean {
  return env.REDIS_URL.length > 0;
}

export function isRedisReady(): boolean {
  return Boolean(isRedisConfigured() && sharedClient && sharedClient.isReady && !manuallyDegraded);
}

export function markRedisDegraded(err?: unknown): void {
  manuallyDegraded = true;
  logThrottled(
    'warn',
    'rate-limit-degraded',
    {
      store: 'degraded',
      fallback: 'memory',
      reason: err ? sanitizeRedisErrorMessage(err) : 'Redis unavailable',
    },
    'Redis rate-limit store degraded; local in-memory fallback active'
  );
}

export function ensureRedisClient(): RedisClientType | null {
  if (!isRedisConfigured()) {
    return null;
  }

  if (sharedClient) {
    return sharedClient;
  }

  const client = createClient({
    url: env.REDIS_URL,
    socket: {
      connectTimeout: 3_000,
      reconnectStrategy: (retries) => Math.min(retries * 250, 5_000),
    },
  }) as RedisClientType;

  client.on('ready', () => {
    const isReconnect = hasConnectedOnce;
    hasConnectedOnce = true;
    manuallyDegraded = false;
    logThrottled(
      'info',
      isReconnect ? 'redis-reconnected' : 'redis-connected',
      { store: 'redis', reconnected: isReconnect },
      isReconnect
        ? 'Redis connection re-established; shared rate-limit store active'
        : 'Redis connection established; shared rate-limit store active'
    );
  });

  client.on('error', (err) => {
    manuallyDegraded = true;
    logThrottled(
      'warn',
      'redis-error',
      { store: 'degraded', reason: sanitizeRedisErrorMessage(err) },
      'Redis connection error; rate limiting falling back to process-local memory store'
    );
  });

  client.on('end', () => {
    if (initialized) {
      manuallyDegraded = true;
      logThrottled(
        'warn',
        'redis-end',
        { store: 'degraded' },
        'Redis connection closed; rate limiting using process-local memory fallback'
      );
    }
  });

  sharedClient = client;
  initialized = true;

  connectingPromise = client
    .connect()
    .then(() => {
      connectingPromise = null;
    })
    .catch((err) => {
      connectingPromise = null;
      markRedisDegraded(err);
    });

  return sharedClient;
}

export async function sendRedisCommand(args: string[]): Promise<RedisReply> {
  const client = ensureRedisClient();
  if (!client || !client.isReady) {
    throw new Error('REDIS_UNAVAILABLE');
  }
  const reply = await client.sendCommand(args);
  return reply as unknown as RedisReply;
}

export async function closeRedisClient(): Promise<void> {
  const client = sharedClient;
  initialized = false;
  sharedClient = null;
  connectingPromise = null;
  hasConnectedOnce = false;
  manuallyDegraded = false;

  if (!client) return;

  try {
    if (client.isOpen) {
      await Promise.race([
        client.quit(),
        new Promise<void>((resolve) => {
          setTimeout(() => {
            client.destroy?.();
            resolve();
          }, 1_500).unref();
        }),
      ]);
    }
  } catch {
    try {
      client.destroy?.();
    } catch {
      // Ignore cleanup errors during shutdown.
    }
  }
}

export function getRateLimitStorageHealth(): RateLimitStorageHealth {
  const keyPrefix = `${env.RATE_LIMIT_KEY_PREFIX}:${env.NODE_ENV}`;

  if (!isRedisConfigured()) {
    return {
      store: 'memory',
      redisConfigured: false,
      redisConnected: false,
      sharedAcrossInstances: false,
      keyPrefix,
      message:
        'Single-process in-memory rate-limit store active (REDIS_URL not configured).',
    };
  }

  // Trigger lazy connection attempt on first health check when configured.
  ensureRedisClient();

  if (isRedisReady()) {
    return {
      store: 'redis',
      redisConfigured: true,
      redisConnected: true,
      sharedAcrossInstances: true,
      keyPrefix,
      message: 'Shared Redis rate-limit store connected and healthy.',
    };
  }

  return {
    store: 'degraded',
    redisConfigured: true,
    redisConnected: false,
    sharedAcrossInstances: false,
    keyPrefix,
    message:
      'Redis is configured but unavailable; local in-memory rate-limit fallback is active (single-process only).',
  };
}

export function getRedisConnectPromise(): Promise<void> | null {
  return connectingPromise;
}
