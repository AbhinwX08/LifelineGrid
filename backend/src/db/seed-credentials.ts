/**
 * Centralized synthetic demonstration seed credential configuration.
 *
 * Security rules:
 * - Outside automated tests, `DEMO_SEED_PASSWORD` MUST be explicitly configured.
 * - Never fall back to a predictable password for actual database seeding.
 * - Never log, print, or include password values or hashes in error messages.
 */

const TEST_ONLY_DEMO_SEED_PASSWORD = 'LifelineDemo!2026';

export function isAutomatedTestEnvironment(): boolean {
  return process.env['NODE_ENV'] === 'test' || process.env['VITEST'] === 'true';
}

export function resolveDemoSeedPassword(): string {
  const configured = process.env['DEMO_SEED_PASSWORD']?.trim();
  if (configured && configured.length > 0) {
    return configured;
  }
  if (isAutomatedTestEnvironment()) {
    return TEST_ONLY_DEMO_SEED_PASSWORD;
  }
  throw new Error(
    'SAFETY BLOCK: DEMO_SEED_PASSWORD must be explicitly configured before running synthetic demo seeds outside automated tests. Refusing to use a predictable fallback password.'
  );
}
