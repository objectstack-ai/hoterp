import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, devices } from '@playwright/test';
import { partBySize, secondsOf } from './test/kit/parts';

const TEST_DIR = 'test/browser';
/** Of a file that has no measured time yet. Longer than most, so that a part does not get several long ones unnoticed. */
const NOT_MEASURED = 200;

/**
 * BROWSER_TESTS_PART=2/6 runs the second of six parts, by how long each file took in CI (test/kit/README.md). ⛔ Not `--shard`: Playwright gives every part the same number of
 * tests, one after the other in the order of their names, and so one part took four times as long as another. ⛔ Nor by the number of bytes: one file takes three times as long for them as another.
 */
const filesOfPart = (part: string) => {
  const [, index, count] = (/^(\d+)\/(\d+)$/.exec(part) ?? []).map(Number);
  if (!(index >= 1 && index <= count)) throw new Error(`BROWSER_TESTS_PART is ${part}. It must be like 2/6.`);
  // The files Playwright takes by itself. ⛔ Not as globs: a name with [ ] or { } would not match itself, and its tests would run in no part.
  const files = readdirSync(TEST_DIR, { recursive: true, encoding: 'utf8' }).filter((file) => /\.(spec|test)\.[cm]?[jt]sx?$/.test(file));
  return partBySize(files, { index, count }, (file) => file, (file) => secondsOf(`${TEST_DIR}/${file.replaceAll('\\', '/')}`, NOT_MEASURED)).map(
    (file) => new RegExp(`/${TEST_DIR}/${file}`.replace(/[^\w/]/g, '\\$&') + '$'),
  );
};
const part = process.env.BROWSER_TESTS_PART;

// `pnpm test:browser`: walks the built app in a browser, on a real PostgreSQL (test/kit/README.md).
export default defineConfig({
  testDir: TEST_DIR,
  globalSetup: resolve(import.meta.dirname, 'test/kit/build-scripts.ts'), // whole, because the trials take this configuration over
  ...(part ? { testMatch: filesOfPart(part) } : {}),
  // Each file starts an app of its own, one at a time.
  workers: 1,
  timeout: 60_000,
  // The first page after a start loads the whole console, and on a slow machine of CI its rows came after the 5 seconds that Playwright waits. No browser test is one of speed.
  expect: { timeout: 15_000 },
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { ...devices['Desktop Chrome'], screenshot: 'only-on-failure', trace: 'retain-on-failure' },
});
