import { defineConfig } from 'vitest/config';
import { BySize } from './test/kit/by-size';

// `pnpm test:postgres`: tests of what several people do at once, against the built app on a real PostgreSQL (test/kit/README.md).
export default defineConfig({
  test: {
    include: ['test/postgres/**/*.{test,spec}.ts'],
    // Each file builds and starts an app of its own, on an empty database, and signs its users in.
    hookTimeout: 180_000,
    // 40 people at once on one server take seconds, and PostgreSQL waits one second before it breaks a deadlock.
    testTimeout: 60_000,
    // One app at a time: a second one would take the processor away from the calls being raced.
    fileParallelism: false,
    sequence: { sequencer: BySize },
  },
});
