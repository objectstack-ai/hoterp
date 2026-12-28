import { defineConfig, mergeConfig } from 'vitest/config';
import company from './vitest.company.config';

// `pnpm test:company:update`: the month of `pnpm test:company`, begun on the version that was published last and finished on this one (docs/company-test/design.md, *The update*).
const config = mergeConfig(company, defineConfig({
  test: {
    // It installs and builds the published version, unless that is kept from before.
    hookTimeout: 600_000,
  },
}));
// Lists are joined there, and this file is the one that the other command leaves out.
config.test = { ...config.test, include: ['test/company/update.test.ts'], exclude: [] };
export default config;
