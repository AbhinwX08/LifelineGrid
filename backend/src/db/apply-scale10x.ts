import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

for (const candidate of [
  path.resolve(process.cwd(), 'backend', '.env'),
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), '..', '.env'),
]) {
  if (fs.existsSync(candidate)) {
    dotenv.config({ path: candidate });
  }
}

async function main(): Promise<void> {
  if (process.env['NODE_ENV'] === 'production') {
    throw new Error('SAFETY BLOCK: Refusing to run scale10x additive seed in production.');
  }
  const {
    closeDatabasePool,
    describeSafeDatabaseTarget,
    getDatabaseClient,
  } = await import('../config/database.js');
  const { seedScale10xDataset } = await import('./seed-scale10x-dataset.js');

  const client = await getDatabaseClient();
  if (!client) {
    throw new Error('Database client could not be initialized. Check DATABASE_ENGINE / DATABASE_URL.');
  }

  const target = describeSafeDatabaseTarget(client.engine);
  try {
    const started = Date.now();
    const counts = await client.withTransaction((tx) => seedScale10xDataset(tx));
    console.log(
      JSON.stringify(
        {
          command: 'seed:scale10x-additive',
          engine: client.engine,
          target,
          durationMs: Date.now() - started,
          processed: counts,
        },
        null,
        2
      )
    );
  } finally {
    await closeDatabasePool();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
