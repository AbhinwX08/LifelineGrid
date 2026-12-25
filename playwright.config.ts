import fs from 'node:fs';
import { defineConfig } from '@playwright/test';

const SYSTEM_CHROME_MAC = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const useSystemChrome = !process.env['CI'] && fs.existsSync(SYSTEM_CHROME_MAC);

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: {
    baseURL: process.env['E2E_BASE_URL'] || 'http://localhost:4173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: useSystemChrome
      ? {
          executablePath: SYSTEM_CHROME_MAC,
          args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
        }
      : {},
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
