import { resolve } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const COMPUTER = { viewport: { width: 1440, height: 900 } };

// `pnpm test:company:browser`: the month of docs/company-test/story.md on the screens (docs/company-test/design.md, *In the browser*). Every night, never on a pull request.
export default defineConfig({
  testDir: 'test/company/browser',
  outputDir: 'test-results/company-browser',
  globalSetup: resolve(import.meta.dirname, 'test/kit/build-scripts.ts'),
  // One server at a time. The two languages are two jobs of the night, each on a machine of its own.
  workers: 1,
  timeout: 300_000,
  expect: { timeout: 30_000 },
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report-company' }]] : 'list',
  use: { ...devices['Desktop Chrome'], ...COMPUTER, actionTimeout: 15_000, screenshot: 'only-on-failure', trace: 'retain-on-failure' },
  projects: [
    { name: 'english', use: { locale: 'en-US' } },
    { name: 'chinese', use: { locale: 'zh-CN' } },
  ],
});
