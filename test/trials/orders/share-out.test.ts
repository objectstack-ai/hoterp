import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openWaiting } from '../../orders/reserving/volume';

// The target of docs/stages/02/design.md for the job of rule 43: when all 5,000 lines that wait can be served, one run finishes within eight minutes. On a
// platform that gives the body of a job no transaction the job runs as an action, 20 seconds at a time, and the sum is an upper limit.
describe('sharing out among 5,000 lines that can all be served', () => {
  let orders: Awaited<ReturnType<typeof openWaiting>>;
  beforeAll(async () => { orders = await openWaiting(); }, 400_000);
  afterAll(() => orders?.stop());

  it('goes on in the order of rule 43 from one run to the next', async () => {
    await orders.comesIn(5_000);
    let [served, took, longest, runs] = [0, 0, 0, 0];
    while (served < 5_000) {
      const run = await orders.run();
      const now = await orders.served();
      expect(now).toBeGreaterThan(served);
      [served, took, longest, runs] = [now, took + run.took, Math.max(longest, run.longest), runs + 1];
      console.log(`${runs} runs, ${served} lines, ${Math.round(took)} ms, longest transaction ${Math.round(longest)} ms`);
    }
    expect(took).toBeLessThan(480_000);
    expect(longest).toBeLessThan(5_000);
  }, 900_000);
});
