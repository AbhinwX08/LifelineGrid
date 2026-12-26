import { createApp } from './app.js';
import { closeDatabasePool } from './config/database.js';
import { closeRedisClient } from './config/redis.js';
import { closeEventPubSub, startEventPubSub } from './config/redis-pubsub.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { missionOutboxBus } from './modules/missions/mission.outbox.js';

const app = createApp();

const server = app.listen(env.PORT, env.HOST, () => {
  void startEventPubSub();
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
    { signal, activeSseStreams: missionOutboxBus.getActiveStreamCount() },
    'Shutdown signal received, draining SSE streams and closing server gracefully'
  );

  // Close live SSE streams immediately so keep-alive sockets do not stall shutdown.
  missionOutboxBus.shutdownAllStreams();
  server.closeIdleConnections?.();

  server.close(async () => {
    try {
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
