import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openWaiting } from '../../orders/reserving/volume';

// The targets of docs/stages/02/design.md for the job of rule 43: one run finishes within a minute when little is free, and within eight when all 5,000 lines
// that wait can be served. On a platform that gives the body of a job no transaction the job runs as an action, 20 seconds at a time, and the sum is an upper limit.
describe('sharing out among 5,000 lines that wait', () => {
  let orders: Awaited<ReturnType<typeof openWaiting>>;
  beforeAll(async () => { orders = await openWaiting(); }, 400_000);
  afterAll(() => orders?.stop());

  /** Runs until so many lines are served, and at least once. */
  const serve = async (lines: number) => {
    let [served, took, longest, runs] = [await orders.served(), 0, 0, 0];
    do {
      const run = await orders.run();
      const now = await orders.served();
      if (lines) expect(now).toBeGreaterThan(served);
      [served, took, longest, runs] = [now, took + run.took, Math.max(longest, run.longest), runs + 1];
      console.log(`${runs} runs, ${served} lines, ${Math.round(took)} ms, longest transaction ${Math.round(longest)} ms`);
    } while (served < lines);
    expect(served).toBe(lines);
    expect(longest).toBeLessThan(5_000);
    return took;
  };

  it('goes on in the order of rule 43 from one run to the next', async () => {
    expect(await serve(0)).toBeLessThan(60_000);
    await orders.comesIn(200);
    const first = await serve(200);
    expect(first).toBeLessThan(60_000);
    await orders.comesIn(5_000);
    expect(first + (await serve(5_000))).toBeLessThan(480_000);
  }, 900_000);
});
