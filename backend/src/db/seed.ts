import type { DatabaseClient } from '../config/database.js';
import { logger } from '../config/logger.js';
import { seedAuthWorkspaces } from './seed-auth-extras.js';
import { seedCareMissionOrchestratorScenario } from './seed-cm-demo.js';
import { seedCoreEntities } from './seed-core.js';
import { seedExpandedDataset } from './seed-expanded-dataset.js';
import { seedMissingFleetRecords } from './seed-fleet-extras.js';
import { seedScale10xDataset } from './seed-scale10x-dataset.js';
import { seedTricityDataset } from './seed-tricity-dataset.js';
import { seedTrustnetAndScenarios } from './seed-trustnet-and-scenarios.js';
import { seedTrustnetPassports } from './seed-trustnet-passports.js';

export async function runSeeds(client: DatabaseClient): Promise<void> {
  if (process.env['NODE_ENV'] === 'production') {
    throw new Error('SAFETY BLOCK: Synthetic demo seeds must never run when NODE_ENV=production.');
  }

  const profile = process.env['DEMO_DATASET_PROFILE'] || 'core';
  logger.info({ engine: client.engine, profile }, 'Running deterministic synthetic demo seeds');
  await client.withTransaction(async (tx) => {
    await seedCoreEntities(tx);
    await seedTrustnetAndScenarios(tx);
    await seedAuthWorkspaces(tx);
    await seedCareMissionOrchestratorScenario(tx);
    await seedTrustnetPassports(tx);
    await seedMissingFleetRecords(tx);
    if (profile === 'tricity' || profile === 'expanded' || profile === 'scale10x') {
      await seedTricityDataset(tx);
    }
    if (profile === 'expanded' || profile === 'scale10x') {
      await seedExpandedDataset(tx);
    }
    if (profile === 'scale10x') {
      await seedScale10xDataset(tx);
    }
  });
  logger.info({ profile }, 'Seed completed cleanly (idempotent)');
}
