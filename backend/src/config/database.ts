import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';
import { env } from './env.js';
import { logger } from './logger.js';

const { Pool } = pg;

export type DatabaseEngine = 'none' | 'postgres' | 'pglite';
export type DatabaseHealthStatus = 'not_configured' | 'connected' | 'disconnected';

export interface QueryResultLike<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number | null;
}

export interface DatabaseClient {
  readonly engine: Exclude<DatabaseEngine, 'none'>;
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<QueryResultLike<T>>;
  exec(sql: string): Promise<void>;
  withTransaction<T>(fn: (tx: DatabaseClient) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export interface DatabaseHealth {
  status: DatabaseHealthStatus;
  engine: DatabaseEngine;
  target: string;
  postgisAvailable: boolean;
  schemaMigrationsCount: number;
  latencyMs?: number;
  message: string;
}

/**
 * Returns a safe, credential-free description of the configured database target.
 * Never returns passwords, usernames, query tokens, or raw connection strings.
 */
export function describeSafeDatabaseTarget(
  engine: DatabaseEngine = resolveDatabaseEngine()
): string {
  if (engine === 'none') return 'none';
  if (engine === 'pglite') {
    if (env.PGLITE_DATA_DIR === 'memory://') return 'pglite:memory://';
    return `pglite:${path.basename(path.resolve(process.cwd(), env.PGLITE_DATA_DIR))}`;
  }
  const raw = env.DATABASE_URL.trim();
  if (!raw) return 'postgres:<missing DATABASE_URL>';
  try {
    const parsed = new URL(raw);
    const port = parsed.port || '5432';
    const dbName = parsed.pathname.replace(/^\//, '') || '<default>';
    return `postgres://${parsed.hostname}:${port}/${dbName}`;
  } catch {
    return 'postgres:<invalid URL>';
  }
}

let pgPool: pg.Pool | null = null;
let pgliteInstance: PGlite | null = null;
let activeClient: DatabaseClient | null = null;

export function resolveDatabaseEngine(): DatabaseEngine {
  if (env.DATABASE_ENGINE) {
    return env.DATABASE_ENGINE;
  }
  if (env.DATABASE_URL.trim().length > 0) {
    return 'postgres';
  }
  return 'none';
}

export function isDatabaseConfigured(): boolean {
  const engine = resolveDatabaseEngine();
  if (engine === 'none') return false;
  if (engine === 'postgres') return env.DATABASE_URL.trim().length > 0;
  return true;
}

export function wrapPgQueryable(
  queryable: pg.Pool | pg.PoolClient,
  isPool: boolean
): DatabaseClient {
  const client: DatabaseClient = {
    engine: 'postgres',
    async query<T = Record<string, unknown>>(text: string, params?: unknown[]) {
      const result = await queryable.query(text, params);
      return { rows: result.rows as T[], rowCount: result.rowCount };
    },
    async exec(sql: string) {
      await queryable.query(sql);
    },
    async withTransaction<T>(fn: (tx: DatabaseClient) => Promise<T>) {
      if (!isPool) {
        return fn(client);
      }
      const poolClient = await (queryable as pg.Pool).connect();
      try {
        await poolClient.query('BEGIN');
        const txClient = wrapPgQueryable(poolClient, false);
        const result = await fn(txClient);
        await poolClient.query('COMMIT');
        return result;
      } catch (error) {
        await poolClient.query('ROLLBACK');
        throw error;
      } finally {
        poolClient.release();
      }
    },
    async close() {
      if (isPool) {
        await (queryable as pg.Pool).end();
      }
    },
  };
  return client;
}

export function wrapPGlite(instance: PGlite): DatabaseClient {
  const client: DatabaseClient = {
    engine: 'pglite',
    async query<T = Record<string, unknown>>(text: string, params?: unknown[]) {
      const result = await instance.query<T>(text, params);
      return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
    },
    async exec(sql: string) {
      await instance.exec(sql);
    },
    async withTransaction<T>(fn: (tx: DatabaseClient) => Promise<T>) {
      return instance.transaction(async (rawTx) => {
        const txClient: DatabaseClient = {
          engine: 'pglite',
          async query<R = Record<string, unknown>>(text: string, params?: unknown[]) {
            const result = await rawTx.query<R>(text, params);
            return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
          },
          async exec(sql: string) {
            await rawTx.exec(sql);
          },
          async withTransaction<R>(innerFn: (innerTx: DatabaseClient) => Promise<R>) {
            return innerFn(txClient);
          },
          async close() {
            // Transactions are managed by outer scope.
          },
        };
        return fn(txClient);
      });
    },
    async close() {
      await instance.close();
    },
  };
  return client;
}

export function createInMemoryPGliteClient(): DatabaseClient {
  const instance = new PGlite('memory://');
  return wrapPGlite(instance);
}

export async function getDatabaseClient(): Promise<DatabaseClient | null> {
  const engine = resolveDatabaseEngine();
  if (engine === 'none') {
    return null;
  }

  if (activeClient) {
    return activeClient;
  }

  if (engine === 'postgres') {
    if (!env.DATABASE_URL.trim()) {
      throw new Error(
        'DATABASE_ENGINE=postgres requires DATABASE_URL to be set. Refusing to fall back to PGlite.'
      );
    }
    let sslConfig: false | { rejectUnauthorized: boolean } | undefined;
    if (env.DATABASE_SSL === 'true') {
      sslConfig = { rejectUnauthorized: false };
    } else if (env.DATABASE_SSL === 'false') {
      sslConfig = false;
    } else {
      try {
        const parsed = new URL(env.DATABASE_URL);
        const isLocal =
          parsed.hostname === 'localhost' ||
          parsed.hostname === '127.0.0.1' ||
          parsed.hostname === '::1';
        if (parsed.searchParams.get('sslmode') === 'require' || !isLocal) {
          sslConfig = { rejectUnauthorized: false };
        }
      } catch {
        sslConfig = undefined;
      }
    }
    pgPool = new Pool({
      connectionString: env.DATABASE_URL,
      max: env.DATABASE_POOL_MAX,
      connectionTimeoutMillis: env.DATABASE_CONNECT_TIMEOUT_MS,
      idleTimeoutMillis: 30_000,
      statement_timeout: 30_000,
      ...(sslConfig !== undefined ? { ssl: sslConfig } : {}),
    });
    pgPool.on('error', (error: Error) => {
      logger.error({ err: error }, 'Unexpected error on idle PostgreSQL client');
    });
    activeClient = wrapPgQueryable(pgPool, true);
    return activeClient;
  }

  if (engine === 'pglite' && env.DATABASE_URL.trim() && env.NODE_ENV !== 'test') {
    logger.warn(
      { target: describeSafeDatabaseTarget('pglite') },
      'DATABASE_ENGINE=pglite is explicitly set; DATABASE_URL is being ignored.'
    );
  }

  // Embedded PGlite PostgreSQL
  const dataDir =
    env.PGLITE_DATA_DIR === 'memory://'
      ? 'memory://'
      : path.resolve(process.cwd(), env.PGLITE_DATA_DIR);

  if (dataDir !== 'memory://') {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  pgliteInstance = new PGlite(dataDir);
  await pgliteInstance.waitReady;
  activeClient = wrapPGlite(pgliteInstance);
  return activeClient;
}

export async function checkDatabaseHealth(): Promise<DatabaseHealth> {
  const engine = resolveDatabaseEngine();
  const target = describeSafeDatabaseTarget(engine);
  if (engine === 'none') {
    return {
      status: 'not_configured',
      engine: 'none',
      target,
      postgisAvailable: false,
      schemaMigrationsCount: 0,
      message:
        'DATABASE_ENGINE is set to none and DATABASE_URL is empty. Configure DATABASE_ENGINE=pglite (local WASM Postgres) or DATABASE_URL (PostgreSQL 16 + PostGIS).',
    };
  }

  const startedAt = Date.now();
  try {
    const client = await getDatabaseClient();
    if (!client) {
      return {
        status: 'not_configured',
        engine,
        target,
        postgisAvailable: false,
        schemaMigrationsCount: 0,
        message: 'DATABASE_URL is not configured for PostgreSQL engine.',
      };
    }

    await client.query('SELECT 1');
    const postgisResult = await client.query<{ installed: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'postgis') AS installed`
    );
    const postgisAvailable = Boolean(postgisResult.rows[0]?.installed);

    let schemaMigrationsCount = 0;
    const migrationsTableExists = await client.query<{ exists: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM information_schema.tables
         WHERE table_schema = 'public' AND table_name = 'schema_migrations'
       ) AS exists`
    );
    if (migrationsTableExists.rows[0]?.exists) {
      const countResult = await client.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM schema_migrations`
      );
      schemaMigrationsCount = Number(countResult.rows[0]?.cnt ?? '0');
    }

    const message =
      engine === 'pglite'
        ? 'Embedded PostgreSQL (PGlite WASM) healthy. PostGIS native extension requires external PostgreSQL 16 + PostGIS 3.4.'
        : postgisAvailable
          ? 'PostgreSQL connection healthy with PostGIS extension enabled.'
          : 'PostgreSQL connected, but PostGIS extension is not installed yet (run migration 0000 / 0002).';

    return {
      status: 'connected',
      engine,
      target,
      postgisAvailable,
      schemaMigrationsCount,
      latencyMs: Date.now() - startedAt,
      message,
    };
  } catch (error) {
    logger.warn({ err: error, engine, target }, 'Database readiness check failed');
    return {
      status: 'disconnected',
      engine,
      target,
      postgisAvailable: false,
      schemaMigrationsCount: 0,
      latencyMs: Date.now() - startedAt,
      message: `Unable to reach ${engine} database at ${target}. Check DATABASE_ENGINE, DATABASE_URL, or PGLITE_DATA_DIR.`,
    };
  }
}

export async function closeDatabasePool(): Promise<void> {
  if (activeClient) {
    const closing = activeClient;
    activeClient = null;
    pgPool = null;
    pgliteInstance = null;
    await closing.close();
  }
}
