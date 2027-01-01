import { createApp } from './app.js';
import { closeDatabasePool, getDatabaseClient } from './config/database.js';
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
