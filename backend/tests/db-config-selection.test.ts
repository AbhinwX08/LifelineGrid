import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.js';
import { describeSafeDatabaseTarget } from '../src/config/database.js';

describe('Database engine selection & configuration hardening', () => {
  it('rejects DATABASE_ENGINE=postgres when DATABASE_URL is empty (never falls back to PGlite)', () => {
    expect(() =>
      loadEnv({
        NODE_ENV: 'development',
        DATABASE_ENGINE: 'postgres',
        DATABASE_URL: '',
      })
    ).toThrow(/DATABASE_ENGINE=postgres requires a non-empty DATABASE_URL/i);
  });

  it('rejects DATABASE_ENGINE=postgres when DATABASE_URL is not a postgres(ql):// URL', () => {
    expect(() =>
      loadEnv({
        NODE_ENV: 'development',
        DATABASE_ENGINE: 'postgres',
        DATABASE_URL: 'http://localhost:5432/lifeline',
      })
    ).toThrow(/postgres:\/\/ or postgresql:\/\//i);
  });

  it('accepts explicit DATABASE_ENGINE=postgres with a valid postgresql:// URL', () => {
    const parsed = loadEnv({
      NODE_ENV: 'development',
      DATABASE_ENGINE: 'postgres',
      DATABASE_URL: 'postgresql://lifeline:secret@127.0.0.1:55432/lifeline_ci',
    });
    expect(parsed.DATABASE_ENGINE).toBe('postgres');
  });

  it('redacts credentials in describeSafeDatabaseTarget()', () => {
    const target = describeSafeDatabaseTarget('pglite');
    expect(target).toMatch(/^pglite:/);
    expect(target).not.toContain('secret');
  });
});
