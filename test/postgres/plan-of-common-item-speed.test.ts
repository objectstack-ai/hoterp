import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runCommonScrews } from '../planning/common-screws';

/**
 * *Speed the stage is held to* of docs/stages/05/design.md: *Plan* on an item answers within 2 seconds, also on a screw that goes into very many parts.
 * PLATFORM-GAP objectstack-ai/objectstack#45453: with 3,500 parts the platform still answers *Internal server error* once the work is done. 7,500 are tried in
 * test/trials/planning/common-screws.test.ts.
 */
describe('Plan on a screw that goes into 2,000 parts, on PostgreSQL', () => {
  let company: Awaited<ReturnType<typeof runCommonScrews>>;
  beforeAll(async () => void (company = await runCommonScrews(2000, 1000)), 300_000);
  afterAll(() => company?.close());

  it('answers within 2 seconds', async () => {
    for (const screw of [1, 2, 3, 4]) expect(await company.plan(screw)).toBeLessThan(2000);
  });
});
