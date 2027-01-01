import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

// Load backend/.env first regardless of whether launched from repo root or backend/,
// then fallback to root .env, without ever overwriting explicit process.env variables.
const envCandidates = [
  path.resolve(process.cwd(), 'backend', '.env'),
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), '..', '.env'),
];
for (const candidate of envCandidates) {
  if (fs.existsSync(candidate)) {
    dotenv.config({ path: candidate });
  }
}

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  API_PREFIX: z
    .string()
    .startsWith('/')
    .refine((val) => !val.endsWith('/'), 'API_PREFIX must not end with a trailing slash')
    .default('/api/v1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  HOST: z.string().min(1).default('127.0.0.1'),
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:5173,http://127.0.0.1:5173')
    .transform((raw) =>
      raw
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean)
    ),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900_000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(100),
  RATE_LIMIT_KEY_PREFIX: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[a-zA-Z0-9:_-]+$/, 'RATE_LIMIT_KEY_PREFIX may only contain letters, digits, :, _, and -.')
    .default('lifeline-grid'),
  REDIS_URL: z.string().trim().optional().default(''),
  DATABASE_ENGINE: z.enum(['none', 'postgres', 'pglite']).optional(),
  DATABASE_URL: z.string().optional().default(''),
  DATABASE_TEST_URL: z.string().optional().default(''),
  PGLITE_DATA_DIR: z.string().default('../infrastructure/pglite-data'),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  DATABASE_CONNECT_TIMEOUT_MS: z.coerce.number().int().min(500).max(30_000).default(5000),
  DATABASE_SSL: z.enum(['auto', 'true', 'false']).default('auto'),
  AUTO_MIGRATE_ON_STARTUP: z
    .enum(['true', 'false'])
    .optional()
    .default('false')
    .transform((v) => v === 'true'),
  AUTO_SEED_DEMO_ON_STARTUP: z
    .enum(['true', 'false'])
    .optional()
    .default('false')
    .transform((v) => v === 'true'),
  ALLOW_DEMO_LOGIN: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  PUBLIC_DEMO_AUTO_LOGIN: z
    .enum(['true', 'false'])
    .optional()
    .default('false')
    .transform((v) => v === 'true'),
  SIMULATION_CLOCK_ISO: z.string().trim().optional().default(''),
  AUTH_JWT_SECRET: z.string().min(16).optional(),
  AUTH_JWT_ISSUER: z.string().default('lifeline-grid-api'),
  AUTH_ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
  AUTH_REFRESH_TOKEN_TTL_SECONDS: z.coerce.number().int().min(300).max(2_592_000).default(604_800),
  AUTH_COOKIE_SECURE: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  AUTH_COOKIE_SAMESITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  AUTH_MAX_FAILED_LOGINS: z.coerce.number().int().min(3).max(20).default(5),
  AUTH_LOGIN_LOCK_WINDOW_MINUTES: z.coerce.number().int().min(1).max(60).default(15),
  NOTIFICATION_PROVIDER_MODE: z.enum(['unconfigured', 'email_webhook']).default('unconfigured'),
  NOTIFICATION_WEBHOOK_URL: z.string().trim().optional().default(''),
  NOTIFICATION_API_KEY: z.string().optional().default(''),
  NOTIFICATION_TIMEOUT_MS: z.coerce.number().int().min(500).max(30_000).default(5_000),
  SERVE_FRONTEND_DIST: z
    .enum(['true', 'false'])
    .optional()
    .default('false')
    .transform((v) => v === 'true'),
  FRONTEND_DIST_DIR: z.string().trim().optional().default(''),
  MAP_PROVIDER_MODE: z.enum(['unconfigured', 'osm_openfreemap', 'custom']).default('osm_openfreemap'),
  MAP_STYLE_URL: z.string().trim().optional().default('https://tiles.openfreemap.org/styles/liberty'),
  ROUTING_PROVIDER_MODE: z.enum(['unconfigured', 'osrm', 'valhalla', 'custom']).default('unconfigured'),
  ROUTING_BASE_URL: z.string().trim().optional().default(''),
  DATA_GOV_IN_API_KEY: z.string().trim().optional().default(''),
  OPEN_METEO_ENABLED: z
    .enum(['true', 'false'])
    .optional()
    .default('true')
    .transform((v) => v === 'true'),
  TRAFFIC_PROVIDER_MODE: z.enum(['unconfigured', 'simulated', 'external']).default('unconfigured'),
  TELEMETRY_MODE: z.enum(['simulation', 'live']).default('simulation'),
  VITALS_SIMULATOR_ENABLED: z
    .enum(['true', 'false'])
    .optional()
    .default('true')
    .transform((v) => v === 'true'),
  VITALS_SIMULATOR_INTERVAL_MS: z.coerce
    .number()
    .int()
    .min(15_000)
    .max(300_000)
    .default(45_000),
  ALLOCATION_MAX_FALLBACK_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
  ALLOCATION_RESPONSE_TIMEOUT_SECONDS: z.coerce.number().int().min(15).max(900).default(120),
  ALLOCATION_RELIABILITY_WINDOW_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  ALLOCATION_RELIABILITY_MIN_REQUESTS: z.coerce.number().int().min(1).max(100).default(3),
  ALLOCATION_RELIABILITY_REVIEW_THRESHOLD_PCT: z.coerce.number().min(1).max(100).default(40),
  RETENTION_PRUNING_ENABLED: z
    .enum(['true', 'false'])
    .optional()
    .default('true')
    .transform((v) => v === 'true'),
  OUTBOX_RETENTION_DAYS: z.coerce.number().int().min(1).max(3650).default(30),
  IDEMPOTENCY_RETENTION_DAYS: z.coerce.number().int().min(1).max(365).default(7),
  RETENTION_PRUNE_BATCH_SIZE: z.coerce.number().int().min(10).max(5000).default(500),
  DEFAULT_PUBLIC_TENANT_CODE: z.string().trim().max(80).optional().default(''),
  DEFAULT_PUBLIC_JURISDICTION_CODE: z.string().trim().max(40).optional().default(''),
  AI_PROVIDER: z
    .enum(['grounded_local', 'openai_compatible', 'gemini', 'unconfigured'])
    .default('grounded_local'),
  AI_MODEL_ID: z.string().trim().max(120).optional().default(''),
  AI_API_KEY: z.string().trim().optional().default(''),
  AI_BASE_URL: z.string().trim().optional().default(''),
  AI_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60_000).default(20_000),
  AI_MAX_RETRIES: z.coerce.number().int().min(0).max(3).default(1),
  AI_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(64).max(4096).default(512),
  AI_TEMPERATURE: z.coerce.number().min(0).max(1).default(0.2),
  AI_CONVERSATION_MAX_HISTORY: z.coerce.number().int().min(2).max(24).default(10),
}).superRefine((data, ctx) => {
  if (data.AI_PROVIDER === 'openai_compatible' && data.AI_BASE_URL) {
    let validAiUrl = false;
    try {
      const parsed = new URL(data.AI_BASE_URL);
      validAiUrl =
        data.NODE_ENV === 'production'
          ? parsed.protocol === 'https:' && parsed.hostname.length > 0
          : (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
            parsed.hostname.length > 0;
    } catch {
      validAiUrl = false;
    }
    if (!validAiUrl) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['AI_BASE_URL'],
        message: 'AI_BASE_URL must be a valid http(s):// URL (https:// required in production).',
      });
    }
  }
  if (data.REDIS_URL) {
    let validRedis = false;
    try {
      const parsed = new URL(data.REDIS_URL);
      validRedis =
        (parsed.protocol === 'redis:' || parsed.protocol === 'rediss:') &&
        parsed.hostname.length > 0;
    } catch {
      validRedis = false;
    }
    if (!validRedis) {
      // Never echo the raw REDIS_URL (it may contain credentials).
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['REDIS_URL'],
        message: 'REDIS_URL must be a valid redis:// or rediss:// URL with a hostname.',
      });
    }
  }

  if (data.NOTIFICATION_PROVIDER_MODE === 'email_webhook') {
    let validUrl = false;
    try {
      const parsed = new URL(data.NOTIFICATION_WEBHOOK_URL);
      validUrl =
        data.NODE_ENV === 'production'
          ? parsed.protocol === 'https:' && parsed.hostname.length > 0
          : (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
            parsed.hostname.length > 0;
    } catch {
      validUrl = false;
    }
    if (!validUrl) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['NOTIFICATION_WEBHOOK_URL'],
        message:
          data.NODE_ENV === 'production'
            ? 'NOTIFICATION_WEBHOOK_URL must be a valid https:// URL in production.'
            : 'NOTIFICATION_WEBHOOK_URL must be a valid http:// or https:// URL when NOTIFICATION_PROVIDER_MODE=email_webhook.',
      });
    }
  }

  if (data.DATABASE_ENGINE === 'postgres') {
    const url = data.DATABASE_URL.trim();
    if (!url) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['DATABASE_URL'],
        message:
          'DATABASE_ENGINE=postgres requires a non-empty DATABASE_URL (postgres:// or postgresql://). Refusing to fall back to PGlite.',
      });
    } else if (!/^postgres(ql)?:\/\//i.test(url)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['DATABASE_URL'],
        message:
          'DATABASE_URL must start with postgres:// or postgresql:// when DATABASE_ENGINE=postgres.',
      });
    }
  }

  if (data.AUTH_COOKIE_SAMESITE === 'none' && data.AUTH_COOKIE_SECURE === false) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['AUTH_COOKIE_SECURE'],
      message: 'AUTH_COOKIE_SAMESITE=none requires AUTH_COOKIE_SECURE=true.',
    });
  }

  if (data.NODE_ENV !== 'production') {
    return;
  }

  const effectiveEngine = data.DATABASE_ENGINE ?? (data.DATABASE_URL.trim() ? 'postgres' : 'none');
  if (effectiveEngine !== 'postgres') {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['DATABASE_ENGINE'],
      message: 'Production must use DATABASE_ENGINE=postgres (pglite and none are disallowed).',
    });
  }

  if (!/^postgres(ql)?:\/\//i.test(data.DATABASE_URL.trim())) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['DATABASE_URL'],
      message: 'Production requires a valid postgres:// or postgresql:// DATABASE_URL.',
    });
  }

  const secret = data.AUTH_JWT_SECRET?.trim() ?? '';
  if (secret.length < 32) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['AUTH_JWT_SECRET'],
      message: 'Production requires AUTH_JWT_SECRET with at least 32 characters.',
    });
  } else if (/change[_-]?me|placeholder|dev[_-]?only|example|secret123/i.test(secret)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['AUTH_JWT_SECRET'],
      message: 'Production AUTH_JWT_SECRET must not use a placeholder or example value.',
    });
  }

  if (data.CORS_ORIGINS.length === 0 || data.CORS_ORIGINS.includes('*')) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['CORS_ORIGINS'],
      message: 'Production requires explicit non-wildcard CORS_ORIGINS.',
    });
  }

  if (data.AUTH_COOKIE_SECURE === false) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['AUTH_COOKIE_SECURE'],
      message: 'Production must not disable AUTH_COOKIE_SECURE.',
    });
  }
});

export type AppEnv = z.infer<typeof EnvSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): AppEnv {
  const parsed = EnvSchema.safeParse(source);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  return parsed.data;
}

export const env: AppEnv = loadEnv();

/**
 * Authoritative demo-mode policy shared across auth, fleet discovery, and hospital directory.
 * Returns true in non-production environments, or in production ONLY when the operator
 * explicitly sets ALLOW_DEMO_LOGIN=true for an isolated synthetic demonstration deployment.
 * Never bypasses authentication, RBAC, tenant isolation, or active-account checks.
 */
export function isDemoModeEnabled(source: Pick<AppEnv, 'NODE_ENV' | 'ALLOW_DEMO_LOGIN'> = env): boolean {
  return source.NODE_ENV !== 'production' || source.ALLOW_DEMO_LOGIN === true;
}
