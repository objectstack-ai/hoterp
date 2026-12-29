import { defineConfig, mergeConfig } from 'vitest/config';
import company from './vitest.company.config';

// `pnpm test:company:stories`: random stories of a whole company on the app that is built, told every night by .github/workflows/nightly.yml (docs/company-test/design.md, *3. Random*).
const config = mergeConfig(company, defineConfig({
  test: {
    // Only a story that hangs shall fail by the clock. One that went apart is told a second time, with a look after every step near the end.
    testTimeout: 2_400_000,
  },
}));
// Lists are joined there, and this file is one that the other command leaves out.
config.test = { ...config.test, include: ['test/company/stories.test.ts'], exclude: [] };
export default config;
