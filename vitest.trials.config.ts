import { defineConfig } from 'vitest/config';

// `pnpm test:trials`: what docs/stages/01/trials.md measured, to measure it again after an upgrade of the platform. Not part of CI.
// The settings are those of vitest.postgres.config.ts, with more time for each test.
export default defineConfig({
  test: {
    globalSetup: './test/kit/build-scripts.ts',
    include: ['test/trials/**/*.test.ts'],
    hookTimeout: 180_000,
    testTimeout: 180_000,
    fileParallelism: false,
    disableConsoleIntercept: true,
  },
});
