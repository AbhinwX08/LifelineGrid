import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: false,
    testTimeout: 15000,
    hookTimeout: 30000,
    maxWorkers: 4,
    include: ['tests/**/*.test.ts'],
    env: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      DATABASE_ENGINE: process.env['RUN_PG_CONCURRENCY_TESTS'] === '1' ? 'postgres' : 'pglite',
      PGLITE_DATA_DIR: 'memory://',
      DATABASE_URL:
        process.env['RUN_PG_CONCURRENCY_TESTS'] === '1' ? (process.env['DATABASE_URL'] ?? '') : '',
      // Prevent dotenv from pulling backend/.env's dev REDIS_URL into parallel forks
      // while still allowing explicit shell opt-in (e.g. REDIS_URL=redis://... npm test).
      REDIS_URL: process.env['REDIS_URL'] ?? '',
    },
  },
});
