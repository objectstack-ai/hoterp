import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runCommonScrews } from '../../planning/common-screws';

/**
 * As test/postgres/plan-of-common-item-speed.test.ts, with the volume on which the acceptance found *Plan* too slow (#555).
 * PLATFORM-GAP objectstack-ai/objectstack#45453: it fails with *Internal server error* until the platform is repaired.
 */
describe('Plan on a screw that goes into 7,500 parts', () => {
  let company: Awaited<ReturnType<typeof runCommonScrews>>;
  beforeAll(async () => void (company = await runCommonScrews(7500, 2500)), 300_000);
  afterAll(() => company?.close());

  it('answers within 2 seconds', async () => {
    for (const screw of [1, 2, 3, 4]) {
      const took = await company.plan(screw);
      if (!process.env.MEASURE) expect(took).toBeLessThan(2000);
    }
  });
});
