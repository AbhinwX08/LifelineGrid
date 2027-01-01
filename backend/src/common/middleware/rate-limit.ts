import {
  ipKeyGenerator,
  MemoryStore,
  rateLimit,
  type ClientRateLimitInfo,
  type IncrementResponse,
  type Options,
  type Store,
} from 'express-rate-limit';
import type { RequestHandler } from 'express';
import { RedisStore, type RedisReply } from 'rate-limit-redis';
import { env } from '../../config/env.js';
import {
  ensureRedisClient,
  isRedisConfigured,
  isRedisReady,
  markRedisDegraded,
  sendRedisCommand,
} from '../../config/redis.js';

export function buildRateLimitPrefix(
  limiterName: string,
  nodeEnv: string = env.NODE_ENV,
  basePrefix: string = env.RATE_LIMIT_KEY_PREFIX
): string {
  return `${basePrefix}:${nodeEnv}:${limiterName}:`;
}

export interface ResilientStoreOptions {
  prefix: string;
  redisStore?: Store | null;
  isRedisReadyFn?: () => boolean;
  onRedisError?: (err: unknown) => void;
}

/**
 * Rate-limit store backed by Redis when available, with automatic fallback to
 * a process-local MemoryStore during startup, absence, or runtime Redis outages.
 * Never returns an unbounded/unlimited result when Redis fails.
 */
export class ResilientRateLimitStore implements Store {
  public readonly prefix: string;
  public readonly localKeys = false;
  private readonly memoryStore: MemoryStore;
  private readonly redisStore: Store | null;
  private readonly isRedisReadyFn: () => boolean;
  private readonly onRedisError: (err: unknown) => void;
  private activeMode: 'redis' | 'memory' = 'memory';

  constructor(options: ResilientStoreOptions) {
    this.prefix = options.prefix;
    this.memoryStore = new MemoryStore();
    this.redisStore = options.redisStore ?? null;
    this.isRedisReadyFn = options.isRedisReadyFn ?? isRedisReady;
    this.onRedisError = options.onRedisError ?? markRedisDegraded;
  }

  public getLastMode(): 'redis' | 'memory' {
    return this.activeMode;
  }

  public async init(options: Options): Promise<void> {
    this.memoryStore.init(options);
    if (this.redisStore?.init) {
      try {
        await this.redisStore.init(options);
      } catch (err) {
        this.onRedisError(err);
      }
    }
  }

  private canUseRedis(): boolean {
    return Boolean(this.redisStore && this.isRedisReadyFn());
  }

  public async get(key: string): Promise<ClientRateLimitInfo | undefined> {
    if (this.canUseRedis() && this.redisStore?.get) {
      try {
        const res = await this.redisStore.get(key);
        this.activeMode = 'redis';
        return res;
      } catch (err) {
        this.onRedisError(err);
      }
    }
    this.activeMode = 'memory';
    return this.memoryStore.get(key);
  }

  public async increment(key: string): Promise<IncrementResponse> {
    if (this.canUseRedis() && this.redisStore) {
      try {
        const res = await this.redisStore.increment(key);
        this.activeMode = 'redis';
        return res;
      } catch (err) {
        this.onRedisError(err);
      }
    }
    this.activeMode = 'memory';
    return this.memoryStore.increment(key);
  }

  public async decrement(key: string): Promise<void> {
    if (this.canUseRedis() && this.redisStore) {
      try {
        await this.redisStore.decrement(key);
        this.activeMode = 'redis';
        return;
      } catch (err) {
        this.onRedisError(err);
      }
    }
    this.activeMode = 'memory';
    await this.memoryStore.decrement(key);
  }

  public async resetKey(key: string): Promise<void> {
    if (this.canUseRedis() && this.redisStore) {
      try {
        await this.redisStore.resetKey(key);
        this.activeMode = 'redis';
        return;
      } catch (err) {
        this.onRedisError(err);
      }
    }
    this.activeMode = 'memory';
    await this.memoryStore.resetKey(key);
  }

  public shutdown(): void {
    this.memoryStore.shutdown();
  }
}

export interface CreateRateLimiterOptions {
  name: string;
  windowMs: number;
  limit: number;
  keyGenerator?: Options['keyGenerator'];
  message?: Options['message'];
  skip?: Options['skip'];
  sendCommand?: (...args: string[]) => Promise<RedisReply>;
  redisStoreOverride?: Store | null;
  isRedisReadyFn?: () => boolean;
}

/**
 * Shared rate-limit middleware factory used by all Lifeline Grid limiters.
 * Preserves draft-8 standard headers, disables legacy headers, isolates keys
 * by environment and limiter name, and falls back safely to MemoryStore.
 */
export function createRateLimiter(options: CreateRateLimiterOptions): RequestHandler {
  const prefix = buildRateLimitPrefix(options.name);

  let redisStore: Store | null = null;
  if (options.redisStoreOverride !== undefined) {
    redisStore = options.redisStoreOverride;
  } else if (options.sendCommand) {
    redisStore = new RedisStore({
      prefix,
      sendCommand: options.sendCommand,
    });
  } else if (isRedisConfigured()) {
    ensureRedisClient();
    redisStore = new RedisStore({
      prefix,
      sendCommand: (...args: string[]) => sendRedisCommand(args),
    });
  }

  const store = new ResilientRateLimitStore({
    prefix,
    redisStore,
    isRedisReadyFn: options.isRedisReadyFn,
  });

  return rateLimit({
    windowMs: options.windowMs,
    limit: options.limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    store,
    keyGenerator:
      options.keyGenerator ??
      ((req) => {
        const clientIp =
          env.TRUST_PROXY > 0
            ? req.ip ?? req.socket.remoteAddress ?? 'unknown'
            : req.socket.remoteAddress ?? req.ip ?? 'unknown';
        return ipKeyGenerator(clientIp);
      }),
    validate: {
      // When TRUST_PROXY=0, direct-connection mode intentionally ignores X-Forwarded-For
      // using req.socket.remoteAddress above; keep validation strict whenever TRUST_PROXY>0.
      xForwardedForHeader: env.TRUST_PROXY > 0,
      ...(options.keyGenerator ? { keyGeneratorIpFallback: false } : {}),
    },
    ...(options.message !== undefined ? { message: options.message } : {}),
    ...(options.skip !== undefined ? { skip: options.skip } : {}),
  });
}
