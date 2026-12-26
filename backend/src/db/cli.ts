// Default CLI commands to embedded PGlite when no external PostgreSQL DATABASE_URL is configured.
if (!process.env['DATABASE_ENGINE'] && !(process.env['DATABASE_URL'] || '').trim()) {
  process.env['DATABASE_ENGINE'] = 'pglite';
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
  const { checkDatabaseHealth, closeDatabasePool, getDatabaseClient } = await import(
    '../config/database.js'
  );
  const { resetDevelopmentSchema, runMigrations } = await import('./migrations.js');
  const { runSeeds } = await import('./seed.js');

  const client = await getDatabaseClient();
  if (!client) {
    throw new Error(
      'Database client could not be initialized. Check DATABASE_ENGINE / DATABASE_URL.'
    );
  }

  try {
    if (command === 'migrate') {
      const result = await runMigrations(client);
      console.log(JSON.stringify({ command, engine: client.engine, ...result }, null, 2));
    } else if (command === 'seed') {
      await runMigrations(client);
      await runSeeds(client);
      console.log(JSON.stringify({ command, engine: client.engine, status: 'seeded' }, null, 2));
    } else if (command === 'reset') {
      await resetDevelopmentSchema(client);
      const result = await runMigrations(client);
      await runSeeds(client);
      console.log(
        JSON.stringify({ command, engine: client.engine, status: 'reset_and_seeded', ...result }, null, 2)
      );
    } else if (command === 'status') {
      const health = await checkDatabaseHealth();
      console.log(JSON.stringify({ command, ...health }, null, 2));
    } else {
      throw new Error(`Unknown db command "${command}". Use: migrate | seed | reset | status`);
    }
  } finally {
    await closeDatabasePool();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
