import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

// Load .env files BEFORE reading DATABASE_ENGINE / DATABASE_URL / DEMO_CLOCK_MODE so explicit
// values in backend/.env or root .env are never shadowed by CLI fallback defaults.
// Explicit shell environment variables always take highest precedence (dotenv default).
for (const candidate of [
  path.resolve(process.cwd(), 'backend', '.env'),
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), '..', '.env'),
]) {
  if (fs.existsSync(candidate)) {
    dotenv.config({ path: candidate });
  }
}

const rawEngine = (process.env['DATABASE_ENGINE'] || '').trim();
const rawUrl = (process.env['DATABASE_URL'] || '').trim();

if (!rawEngine && !rawUrl) {
  process.env['DATABASE_ENGINE'] = 'pglite';
} else if (!rawEngine && rawUrl) {
  process.env['DATABASE_ENGINE'] = 'postgres';
}

// Default local demo CLI seeds to current UTC time unless historical mode or explicit ISO is requested.
if (
  !process.env['DEMO_CLOCK_MODE'] &&
  !(process.env['SIMULATION_CLOCK_ISO'] || '').trim() &&
  process.env['NODE_ENV'] !== 'test'
) {
  process.env['DEMO_CLOCK_MODE'] = 'now';
}

const command = process.argv[2] ?? 'status';

async function main(): Promise<void> {
  const {
    checkDatabaseHealth,
    closeDatabasePool,
    describeSafeDatabaseTarget,
    getDatabaseClient,
    resolveDatabaseEngine,
  } = await import('../config/database.js');
  const { resetDevelopmentSchema, runMigrations } = await import('./migrations.js');
  const { runSeeds } = await import('./seed.js');

  const selectedEngine = resolveDatabaseEngine();
  const safeTarget = describeSafeDatabaseTarget(selectedEngine);

  if (selectedEngine === 'pglite' && rawUrl && process.env['NODE_ENV'] !== 'test') {
    console.warn(
      `[db:${command}] WARNING: DATABASE_ENGINE=pglite is explicitly set; ignoring DATABASE_URL.`
    );
  }

  if (
    command === 'reset' &&
    selectedEngine === 'postgres' &&
    process.env['NODE_ENV'] !== 'test' &&
    process.env['ALLOW_POSTGRES_RESET'] !== 'YES'
  ) {
    throw new Error(
      `SAFETY BLOCK: Refusing to destructively reset external PostgreSQL target (${safeTarget}). ` +
        `Set ALLOW_POSTGRES_RESET=YES explicitly if you truly intend to drop and rebuild all tables.`
    );
  }

  const client = await getDatabaseClient();
  if (!client) {
    throw new Error(
      `Database client could not be initialized for engine="${selectedEngine}" (target=${safeTarget}). Check DATABASE_ENGINE / DATABASE_URL.`
    );
  }

  try {
    if (command === 'migrate') {
      const result = await runMigrations(client);
      console.log(
        JSON.stringify({ command, engine: client.engine, target: safeTarget, ...result }, null, 2)
      );
    } else if (command === 'seed') {
      await runMigrations(client);
      await runSeeds(client);
      console.log(
        JSON.stringify(
          { command, engine: client.engine, target: safeTarget, status: 'seeded' },
          null,
          2
        )
      );
    } else if (command === 'reset') {
      await resetDevelopmentSchema(client);
      const result = await runMigrations(client);
      await runSeeds(client);
      console.log(
        JSON.stringify(
          { command, engine: client.engine, target: safeTarget, status: 'reset_and_seeded', ...result },
          null,
          2
        )
      );
    } else if (command === 'seed:demo-capacity') {
      const { seedDemoUrbanCapacity } = await import('./seed-demo-urban-capacity.js');
      const result = await client.withTransaction((tx) => seedDemoUrbanCapacity(tx));
      console.log(
        JSON.stringify({ command, engine: client.engine, target: safeTarget, ...result }, null, 2)
      );
    } else if (command === 'renew:demo-readiness') {
      const { renewDemoReadiness } = await import('./renew-demo-readiness.js');
      const result = await client.withTransaction((tx) => renewDemoReadiness(tx));
      console.log(
        JSON.stringify({ command, engine: client.engine, target: safeTarget, ...result }, null, 2)
      );
    } else if (command === 'demo:reset-happy-path') {
      const { resetHappyPathDemo } = await import('./reset-happy-path-demo.js');
      const result = await client.withTransaction((tx) => resetHappyPathDemo(tx));
      console.log(
        JSON.stringify({ command, engine: client.engine, target: safeTarget, ...result }, null, 2)
      );
    } else if (command === 'status') {
      const health = await checkDatabaseHealth();
      console.log(JSON.stringify({ command, ...health }, null, 2));
      if (health.status !== 'connected') {
        process.exitCode = 1;
      }
    } else {
      throw new Error(
        `Unknown db command "${command}". Use: migrate | seed | seed:demo-capacity | renew:demo-readiness | demo:reset-happy-path | reset | status`
      );
    }
  } finally {
    await closeDatabasePool();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
