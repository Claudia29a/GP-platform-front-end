import { defineConfig, devices } from '@playwright/test';

/**
 * User story nr 16: the daily synthetic journey against the live site (SITE_URL). Read-only: it signs in as the
 * smoke-test patient and opens pages, but never sends, books or changes anything. The first sign-in may wake the
 * sleeping apps, so the timeouts allow a cold start.
 */
export default defineConfig({
  testDir: './e2e-production',
  testMatch: '**/*.prod.ts',
  outputDir: './e2e-production/test-output/artifacts',
  workers: 1,
  retries: 0,
  timeout: 240_000,
  expect: { timeout: 120_000 },
  reporter: [['list'], ['html', { outputFolder: 'e2e-production/test-output/report', open: 'never' }]],
  use: {
    baseURL: process.env['SITE_URL'],
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
