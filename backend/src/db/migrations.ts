import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseClient } from '../config/database.js';
import { logger } from '../config/logger.js';

export interface MigrationResult {
  applied: string[];
  skipped: string[];
  postgisEnabled: boolean;
}

const DEFAULT_MIGRATIONS_DIR = path.resolve(process.cwd(), '..', 'database', 'migrations');

export function resolveMigrationsDir(customDir?: string): string {
  if (customDir) return customDir;
  if (fs.existsSync(DEFAULT_MIGRATIONS_DIR)) return DEFAULT_MIGRATIONS_DIR;
  return path.resolve(process.cwd(), 'database', 'migrations');
}

async function ensureMigrationsTable(client: DatabaseClient): Promise<void> {
  await client.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      checksum_sha256 TEXT NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);
}

function sha256(content: string): string {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

export async function isPostgisInstalled(client: DatabaseClient): Promise<boolean> {
  const result = await client.query<{ installed: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'postgis') AS installed`
  );
  return Boolean(result.rows[0]?.installed);
}

export async function runMigrations(
  client: DatabaseClient,
  options?: { migrationsDir?: string }
): Promise<MigrationResult> {
  const migrationsDir = resolveMigrationsDir(options?.migrationsDir);
  await ensureMigrationsTable(client);

  const postgisEnabled = await isPostgisInstalled(client);
  const existingRows = await client.query<{ version: string; checksum_sha256: string }>(
    `SELECT version, checksum_sha256 FROM schema_migrations`
  );
  const existingMap = new Map(existingRows.rows.map((row) => [row.version, row.checksum_sha256]));

  const files = fs
    .readdirSync(migrationsDir)
    .filter((file) => /^\d{4}_.+\.sql$/.test(file))
    .sort();

  const applied: string[] = [];
  const skipped: string[] = [];

  for (const file of files) {
    // 0000_init_extensions requires CREATE EXTENSION privilege / PostGIS binary on external Postgres.
    if (file === '0000_init_extensions.sql' && client.engine === 'pglite') {
      skipped.push(`${file} (skipped on embedded PGlite; built-in gen_random_uuid() used)`);
      continue;
    }

    if (file === '0005_postgis_spatial.sql' && !postgisEnabled) {
      skipped.push(`${file} (skipped: postgis extension not available)`);
      continue;
    }

    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    const checksum = sha256(sql);
    const previousChecksum = existingMap.get(file);

    if (previousChecksum) {
      if (previousChecksum !== checksum) {
        throw new Error(
          `Migration checksum mismatch for ${file}. Never edit an already-applied migration.`
        );
      }
      skipped.push(file);
      continue;
    }

    logger.info({ migration: file, engine: client.engine }, 'Applying database migration');
    await client.withTransaction(async (tx) => {
      await tx.exec(sql);
      await tx.query(
        `INSERT INTO schema_migrations (version, checksum_sha256) VALUES ($1, $2)`,
        [file, checksum]
      );
    });
    applied.push(file);
  }

  return { applied, skipped, postgisEnabled };
}

export async function resetDevelopmentSchema(
  client: DatabaseClient,
  options?: { migrationsDir?: string }
): Promise<void> {
  if (process.env['NODE_ENV'] === 'production') {
    throw new Error('SAFETY BLOCK: Refusing to reset database when NODE_ENV=production.');
  }

  const migrationsDir = resolveMigrationsDir(options?.migrationsDir);
  const downDir = path.join(migrationsDir, 'down');
  if (!fs.existsSync(downDir)) {
    throw new Error(`Rollback directory not found: ${downDir}`);
  }

  // On a brand-new empty database there is no schema_migrations table or tables to roll back yet.
  const migrationsTableCheck = await client.query<{ exists: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM information_schema.tables
       WHERE table_schema = 'public' AND table_name = 'schema_migrations'
     ) AS exists`
  );
  if (!migrationsTableCheck.rows[0]?.exists) {
    logger.info(
      { engine: client.engine },
      'Skipping rollback step on empty database (schema_migrations does not exist yet)'
    );
    return;
  }

  const appliedRows = await client.query<{ version: string }>(
    `SELECT version FROM schema_migrations`
  );
  const appliedPrefixes = new Set(appliedRows.rows.map((row) => row.version.slice(0, 4)));

  const downFiles = fs
    .readdirSync(downDir)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .reverse();

  await client.withTransaction(async (tx) => {
    for (const file of downFiles) {
      const prefix = file.slice(0, 4);
      if (!appliedPrefixes.has(prefix)) {
        continue;
      }
      const sql = fs.readFileSync(path.join(downDir, file), 'utf8');
      await tx.exec(sql);
    }
    await tx.exec(`DROP TABLE IF EXISTS schema_migrations;`);
  });
}
