import { defineConfig, mergeConfig } from 'vitest/config';
import base from './vitest.config';

// `pnpm test:shelves`: the tests of stages 1 to 6 once more with all goods on shelves (docs/stages/07/design.md, part 7E, *For the test kit*). How: test/shelves/all-on-shelves.ts.
export default mergeConfig(base, defineConfig({
  test: {
    include: ['batches', 'checks', 'costs', 'counts', 'enquiries', 'low', 'making', 'mixed', 'money', 'movements', 'orders', 'outside', 'planning', 'posting', 'quality', 'requests', 'reverse'].map((part) => `test/${part}/**/*.test.ts`),
    // The demo company has shelves of its own, and so has a test of the check.
    exclude: ['**/demo*.test.ts', '**/loaded.test.ts', 'test/checks/shelves.test.ts'],
    env: { ALL_ON_SHELVES: '1' },
  },
}));
