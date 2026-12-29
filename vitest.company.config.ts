import { defineConfig } from 'vitest/config';

// `pnpm test:company`: a whole company on days of a story, one server after another on one database with its clock moved (docs/company-test/design.md, test/kit/README.md).
export default defineConfig({
  test: {
    globalSetup: './test/kit/build-scripts.ts',
    include: ['test/company/**/*.test.ts'],
    // The update and the random stories have commands and machines of their own: vitest.company-update.config.ts, vitest.company-stories.config.ts.
    exclude: ['test/company/update.test.ts', 'test/company/stories.test.ts'],
    // A hook builds the app, or starts it and signs everybody in.
    hookTimeout: 180_000,
    testTimeout: 180_000,
    // One server at a time, so that no job waits for the processor.
    fileParallelism: false,
    // It says how long a build and a start take.
    disableConsoleIntercept: true,
  },
});
