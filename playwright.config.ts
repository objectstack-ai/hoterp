import { defineConfig, devices } from '@playwright/test';

// `pnpm test:browser`: walks the built app in a browser, on a real PostgreSQL (test/kit/README.md).
export default defineConfig({
  testDir: 'test/browser',
  // Each file starts an app of its own, one at a time.
  workers: 1,
  timeout: 60_000,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { ...devices['Desktop Chrome'], screenshot: 'only-on-failure', trace: 'retain-on-failure' },
});
