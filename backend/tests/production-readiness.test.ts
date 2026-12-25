import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.js';
import { LOG_REDACT_PATHS } from '../src/config/logger.js';

const VALID_PROD_ENV: NodeJS.ProcessEnv = {
  NODE_ENV: 'production',
  DATABASE_ENGINE: 'postgres',
  DATABASE_URL: 'postgresql://app:strong-generated-pass@db.internal:5432/lifeline_grid?sslmode=require',
  AUTH_JWT_SECRET: 'a9f3e7c1b5d80246f1a3c5e7d9b02468f1e3d5c7b9a02468f1e3d5c7b9a02468',
  CORS_ORIGINS: 'https://staging.lifelinegrid.example',
  TRUST_PROXY: '1',
};

describe('Production environment & observability hardening', () => {
  it('accepts a strictly configured production environment', () => {
    const parsed = loadEnv(VALID_PROD_ENV);
    expect(parsed.NODE_ENV).toBe('production');
    expect(parsed.DATABASE_ENGINE).toBe('postgres');
    expect(parsed.TRUST_PROXY).toBe(1);
    expect(parsed.AUTH_COOKIE_SECURE).toBeUndefined(); // defaults to true in auth.tokens.ts
  });

  it('fails fast when production attempts to use embedded PGlite', () => {
    expect(() =>
      loadEnv({
        ...VALID_PROD_ENV,
        DATABASE_ENGINE: 'pglite',
      })
    ).toThrow(/DATABASE_ENGINE/i);
  });

  it('fails fast when production DATABASE_URL is missing or invalid', () => {
    expect(() =>
      loadEnv({
        ...VALID_PROD_ENV,
        DATABASE_URL: '',
      })
    ).toThrow(/DATABASE_URL/i);
  });

  it('fails fast when production AUTH_JWT_SECRET is missing, short, or a placeholder', () => {
    expect(() =>
      loadEnv({
        ...VALID_PROD_ENV,
        AUTH_JWT_SECRET: undefined,
      })
    ).toThrow(/AUTH_JWT_SECRET/i);

    expect(() =>
      loadEnv({
        ...VALID_PROD_ENV,
        AUTH_JWT_SECRET: 'short-secret-value',
      })
    ).toThrow(/AUTH_JWT_SECRET/i);

    expect(() =>
      loadEnv({
        ...VALID_PROD_ENV,
        AUTH_JWT_SECRET: 'change_me_placeholder_secret_value_123456',
      })
    ).toThrow(/placeholder/i);
  });

  it('fails fast when production uses wildcard CORS_ORIGINS or disables Secure cookies', () => {
    expect(() =>
      loadEnv({
        ...VALID_PROD_ENV,
        CORS_ORIGINS: '*',
      })
    ).toThrow(/CORS_ORIGINS/i);

    expect(() =>
      loadEnv({
        ...VALID_PROD_ENV,
        AUTH_COOKIE_SECURE: 'false',
      })
    ).toThrow(/AUTH_COOKIE_SECURE/i);
  });

  it('rejects out-of-range TRUST_PROXY values', () => {
    expect(() =>
      loadEnv({
        ...VALID_PROD_ENV,
        TRUST_PROXY: '99',
      })
    ).toThrow(/TRUST_PROXY/i);
  });

  it('redacts authentication headers, cookies, CSRF tokens, passwords, and secrets in Pino logs', () => {
    expect(LOG_REDACT_PATHS).toEqual(
      expect.arrayContaining([
        'req.headers.authorization',
        'req.headers.cookie',
        'req.headers["x-csrf-token"]',
        'res.headers["set-cookie"]',
        '*.password',
        '*.passwordHash',
        '*.token',
        '*.tokenHash',
        '*.refreshToken',
        '*.csrfToken',
        '*.secret',
        '*.apiKey',
      ])
    );
  });
});
