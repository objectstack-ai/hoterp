import { statSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import { BaseSequencer, type TestSpecification } from 'vitest/node';
import { partBySize } from './test/kit/parts';

const SPEED_TEST = 20_000;

/** For `--shard`: by the number of bytes, which here goes with how long a file takes. A test of speed is short to write and takes minutes, so each counts as a long file. */
class BySize extends BaseSequencer {
  async shard(files: TestSpecification[]) {
    const size = ({ moduleId }: TestSpecification) => (moduleId.endsWith('-speed.test.ts') ? SPEED_TEST : statSync(moduleId).size);
    return partBySize(files, this.ctx.config.shard!, ({ moduleId }) => moduleId, size);
  }
}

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
