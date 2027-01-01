import type { DatabaseClient } from '../config/database.js';
import { logger } from '../config/logger.js';
import { seedAuthWorkspaces } from './seed-auth-extras.js';
import { seedCareMissionOrchestratorScenario } from './seed-cm-demo.js';
import { seedCoreEntities } from './seed-core.js';
import { seedMissingHospitalAccounts } from './seed-hospital-accounts.js';
import { seedDemoUrbanCapacity } from './seed-demo-urban-capacity.js';
import { seedExpandedDataset } from './seed-expanded-dataset.js';
import { seedMissingFleetRecords } from './seed-fleet-extras.js';
import { seedScale10xDataset } from './seed-scale10x-dataset.js';
import { seedTricityDataset } from './seed-tricity-dataset.js';
import { seedTrustnetAndScenarios } from './seed-trustnet-and-scenarios.js';
import { seedTrustnetPassports } from './seed-trustnet-passports.js';
import { resolveDemoSeedPassword } from './seed-credentials.js';
import { seedAllDemoPatientVitals } from '../modules/patients/patient-vitals.service.js';

/**
 * Deterministic synthetic demonstration seed runner.
 *
 * Dataset profiles (`DEMO_DATASET_PROFILE`):
 * - `core` (default): Single-city synthetic dataset scoped strictly to `demo-metro`
 *   (jurisdiction `IN-DEMO-01`). Includes historical sample mission `CM-2026-DEMO-0001`.
 * - `tricity` (opt-in, multi-city): Adds Chandigarh, Panchkula, and Mohali synthetic fixtures.
 * - `expanded` (opt-in, multi-city): Includes `tricity` plus expanded synthetic records.
 * - `scale10x` (opt-in, multi-city): Includes `expanded` plus 10x synthetic load records.
 */
export async function runSeeds(client: DatabaseClient): Promise<void> {
  if (
    process.env['NODE_ENV'] === 'production' &&
    process.env['ALLOW_DEMO_SEED_IN_PROD'] !== 'true'
  ) {
    throw new Error(
      'SAFETY BLOCK: Synthetic demo seeds must never run when NODE_ENV=production unless ALLOW_DEMO_SEED_IN_PROD=true is explicitly set for an isolated demo deployment.'
    );
  }

  // Fail early before opening a transaction if DEMO_SEED_PASSWORD is missing outside tests.
  resolveDemoSeedPassword();

  const profile = process.env['DEMO_DATASET_PROFILE'] || 'core';
  logger.info({ engine: client.engine, profile }, 'Running deterministic synthetic demo seeds');
  await client.withTransaction(async (tx) => {
    await seedCoreEntities(tx);
    await seedMissingHospitalAccounts(tx);
    await seedTrustnetAndScenarios(tx);
    await seedAuthWorkspaces(tx);
    await seedCareMissionOrchestratorScenario(tx);
    await seedTrustnetPassports(tx);
    await seedMissingFleetRecords(tx);
    if (profile === 'demo-capacity') {
      await seedDemoUrbanCapacity(tx);
    }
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
  // Idempotent, strictly demo-tenant-scoped synthetic vitals seed (runs outside the
  // outer seed transaction because it manages its own per-patient transaction safely).
  await seedAllDemoPatientVitals(client);
  logger.info({ profile }, 'Seed completed cleanly (idempotent)');
}
