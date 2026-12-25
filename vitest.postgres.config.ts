import { statSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import { BaseSequencer, type TestSpecification } from 'vitest/node';

const SPEED_TEST = 20_000;

/**
 * Deals the files out for `--shard` so that every part gets about the same number of bytes, which here goes with how long a file takes.
 * vitest's own way gives every part the same number of files, and with a few files of very different length one part gets the long ones.
 * A test of speed is short to write and takes minutes, so each counts as a long file.
 */
class BySize extends BaseSequencer {
  async shard(files: TestSpecification[]) {
    const { index, count } = this.ctx.config.shard!;
    // Every part works out the same division, so each file is in exactly one: the order must depend on nothing but the files.
    const largestFirst = files
      .map((file) => ({ file, size: file.moduleId.endsWith('-speed.test.ts') ? SPEED_TEST : statSync(file.moduleId).size }))
      .sort((a, b) => b.size - a.size || (a.file.moduleId < b.file.moduleId ? -1 : 1));
    const parts = Array.from({ length: count }, () => ({ size: 0, files: [] as TestSpecification[] }));
    for (const { file, size } of largestFirst) {
      const smallest = parts.reduce((least, part) => (part.size < least.size ? part : least));
      smallest.size += size;
      smallest.files.push(file);
    }
    return parts[index - 1].files;
  }
}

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
    sequence: { sequencer: BySize },
  },
});
