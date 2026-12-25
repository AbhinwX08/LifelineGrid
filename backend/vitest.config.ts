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
    },
  },
});
