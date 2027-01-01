import { createApp } from './app.js';
import { closeDatabasePool, describeSafeDatabaseTarget, getDatabaseClient } from './config/database.js';
import { runMigrations } from './db/migrations.js';
import { runSeeds } from './db/seed.js';
import { seedAllDemoPatientVitals } from './modules/patients/patient-vitals.service.js';
import { closeRedisClient } from './config/redis.js';
import { closeEventPubSub, getEventDistributionHealth, startEventPubSub } from './config/redis-pubsub.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import {
  domainEventBus,
  domainOutboxRelay,
  getOutboxReplayCounters,
} from './modules/events/domain-outbox.service.js';
import { eventHealthRegistry } from './modules/events/event-health-registry.service.js';
import { lifecycleSweepScheduler } from './modules/events/lifecycle-sweep.scheduler.js';
import { missionOutboxBus } from './modules/missions/mission.outbox.js';
import {
  recoverOrphanedSimulationRuns,
  stopAllSimulationTimers,
} from './modules/simulation/simulation.service.js';
import {
  startVitalsDemoSimulator,
  stopVitalsDemoSimulator,
} from './modules/patients/vitals-simulator.js';

const app = createApp();

async function prepareDatabaseOnStartup(): Promise<void> {
  if (env.NODE_ENV === 'test') return;
  if (!env.AUTO_MIGRATE_ON_STARTUP && !env.AUTO_SEED_DEMO_ON_STARTUP) return;

  const db = await getDatabaseClient();
  if (!db) {
    throw new Error('AUTO_MIGRATE_ON_STARTUP / AUTO_SEED_DEMO_ON_STARTUP requires a configured database.');
  }
  const safeTarget = describeSafeDatabaseTarget();

  if (env.AUTO_MIGRATE_ON_STARTUP) {
    logger.info({ target: safeTarget }, 'Running idempotent database migrations on startup');
    const migResult = await runMigrations(db);
    logger.info({ target: safeTarget, ...migResult }, 'Startup migrations completed');
  }

  if (env.AUTO_SEED_DEMO_ON_STARTUP) {
    if (!process.env['DEMO_SEED_PASSWORD']?.trim()) {
      throw new Error(
        'AUTO_SEED_DEMO_ON_STARTUP=true requires DEMO_SEED_PASSWORD to be explicitly configured.'
      );
    }
    const existing = await db.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM users`
    );
    const userCount = Number(existing.rows[0]?.cnt ?? '0');
    if (userCount === 0) {
      logger.info({ target: safeTarget }, 'Empty database detected; running synthetic demo seed once');
      await runSeeds(db);
      logger.info({ target: safeTarget }, 'Initial synthetic demo seed completed');
    } else {
      logger.info(
        { target: safeTarget, userCount },
        'Database already contains users; skipping full seed and running safe idempotent demo vitals check'
      );
      const vitalsRepair = await seedAllDemoPatientVitals(db);
      const repaired = vitalsRepair.results.filter((r) => r.seeded);
      if (repaired.length > 0) {
        logger.info(
          { target: safeTarget, repaired: repaired.map((r) => ({ email: r.email, count: r.count })) },
          'Backfilled missing synthetic demo vitals idempotently without modifying existing users'
        );
      }
    }
  }
}

await prepareDatabaseOnStartup().catch((error: unknown) => {
  logger.fatal(
    { err: error instanceof Error ? error.message : String(error) },
    'Fatal database startup error — refusing to start API server with uninitialized schema'
  );
  process.exit(1);
});

const server = app.listen(env.PORT, env.HOST, () => {
  void startEventPubSub();
  if (env.NODE_ENV !== 'test') {
    domainOutboxRelay.start();
    lifecycleSweepScheduler.start();
    eventHealthRegistry.start(() => {
      const relay = domainOutboxRelay.getHealth();
      const sweep = lifecycleSweepScheduler.getHealth();
      const redis = getEventDistributionHealth();
      const replay = getOutboxReplayCounters();
      return {
        activeSseStreams: domainEventBus.getActiveStreamCount(),
        relay: {
          active: relay.active,
          totalRelayed: relay.totalRelayed,
          totalErrors: relay.totalErrors,
          totalRecoveredClaims: relay.totalRecoveredClaims,
          lastTickAt: relay.lastTickAt,
        },
        replay,
        sweep: {
          active: sweep.active,
          totalRuns: sweep.totalRuns,
          totalErrors: sweep.totalErrors,
          totalLockSkips: sweep.totalLockSkips,
          totalAssignmentsTimedOut: sweep.totalAssignmentsTimedOut,
          totalReferralsExpired: sweep.totalReferralsExpired,
          totalTenantsSkippedNoAdmin: sweep.totalTenantsSkippedNoAdmin,
          totalTenantsFailed: sweep.totalTenantsFailed,
          retentionOutboxDeleted: sweep.retention.totalOutboxDeleted,
          retentionIdempotencyDeleted: sweep.retention.totalIdempotencyDeleted,
        },
        redis: {
          redisConfigured: redis.redisConfigured,
          publisherConnected: redis.publisherConnected,
          subscriberConnected: redis.subscriberConnected,
        },
        lastErrorCategory: sweep.lastError ? 'SWEEP_ERROR' : null,
      };
    });
    void startVitalsDemoSimulator();
    void getDatabaseClient()
      .then((db) => (db ? recoverOrphanedSimulationRuns(db) : null))
      .catch((err) =>
        logger.warn(
          { err: err instanceof Error ? err.message : 'unknown' },
          'Simulation restart recovery check failed'
        )
      );
  }
  logger.info(
    {
      url: `http://${env.HOST}:${env.PORT}${env.API_PREFIX}`,
      env: env.NODE_ENV,
    },
    'Lifeline Grid API server started'
  );
});

let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info(
    {
      signal,
      activeSseStreams: missionOutboxBus.getActiveStreamCount(),
      activeWorkspaceSseStreams: domainEventBus.getActiveStreamCount(),
    },
    'Shutdown signal received, draining SSE streams and closing server gracefully'
  );

  // Stop outbox relay, simulation timers, and close live SSE streams immediately.
  eventHealthRegistry.stop();
  void eventHealthRegistry.markStatusOnShutdown('DRAINING');
  stopVitalsDemoSimulator();
  stopAllSimulationTimers();
  lifecycleSweepScheduler.stop();
  domainOutboxRelay.stop();
  missionOutboxBus.shutdownAllStreams();
  domainEventBus.shutdownAllStreams();
  server.closeIdleConnections?.();

  server.close(async () => {
    try {
      await eventHealthRegistry.markStatusOnShutdown('STOPPED');
      await Promise.all([closeDatabasePool(), closeEventPubSub(), closeRedisClient()]);
      logger.info('Database pool and Redis clients closed. Exiting cleanly.');
      process.exit(0);
    } catch (error) {
      logger.error({ err: error }, 'Error during graceful shutdown');
      process.exit(1);
    }
  });

  // Force exit after 10 seconds if connections hang.
  setTimeout(() => {
    server.closeAllConnections?.();
    logger.error('Forced shutdown after timeout');
    process.exit(1);
  }, 10_000).unref();
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('unhandledRejection', (reason) => {
  logger.error(
    { err: reason instanceof Error ? reason : { message: String(reason) } },
    'Unhandled promise rejection detected'
  );
});
process.on('uncaughtException', (error) => {
  logger.fatal({ err: error }, 'Uncaught exception detected, initiating graceful shutdown');
  void shutdown('uncaughtException');
});
