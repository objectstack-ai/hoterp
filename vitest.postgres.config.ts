import { defineConfig } from 'vitest/config';
import { BySeconds } from './test/kit/by-seconds';

// `pnpm test:postgres`: tests of what several people do at once, against the built app on a real PostgreSQL (test/kit/README.md).
export default defineConfig({
  test: {
    globalSetup: './test/kit/build-scripts.ts',
    include: ['test/postgres/**/*.{test,spec}.ts'],
    // Each file builds and starts an app of its own, on an empty database, and signs its users in.
    hookTimeout: 180_000,
    // Rounds of 40 people at once take seconds, a minute and more on a slow machine of CI. This only ends a test that hangs. How fast something must be for a person, the
    // test itself says.
    testTimeout: 180_000,
    // One app at a time: a second one would take the processor away from the calls being raced.
    fileParallelism: false,
    sequence: { sequencer: BySeconds },
  },
});
