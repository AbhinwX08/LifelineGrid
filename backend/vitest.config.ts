import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: false,
    testTimeout: 15000,
    hookTimeout: 30000,
    poolOptions: {
      forks: {
        maxForks: 4,
      },
    },
    include: ['tests/**/*.test.ts'],
    env: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      DATABASE_ENGINE: 'pglite',
      PGLITE_DATA_DIR: 'memory://',
      DATABASE_URL: '',
      // Prevent dotenv from pulling backend/.env's dev REDIS_URL into parallel forks
      // while still allowing explicit shell opt-in (e.g. REDIS_URL=redis://... npm test).
      REDIS_URL: process.env['REDIS_URL'] ?? '',
    },
  },
});
