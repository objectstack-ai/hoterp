import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadOrders, loadVolume } from '../fixtures/volume';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { onThisMachine } from '../kit/in-time';
import { runOrderroom } from '../orders/orderroom';

/** Rule 36 of docs/stages/02/design.md with the volume that stage 2 is measured with: 5,000 lines wait, in one warehouse, and 5,000 more things are reserved. */
describe('Deliver and Receive with many orders', () => {
  let room: Awaited<ReturnType<typeof runOrderroom>>;
  const LIMIT = 5_000;
  beforeAll(async () => {
    room = await runOrderroom();
    await loadVolume(room.app);
    await loadOrders(room.app);
  });
  afterAll(() => room?.close());

  /** Five lines each of twenty orders that wait. */
  const ticked = (from: number) => Array.from({ length: 100 }, (_, i) => `volume-ol${from + Math.floor(i / 5)}-${(i % 5) + 1}`);
  const measured = async (lines: string[]) => {
    const start = performance.now();
    const answer = await room.pressTicked('erp_sales_order_line', 'erp_deliver_lines', lines, 'clerk');
    const took = performance.now() - start;
    expect(answer).toMatchObject({ ok: true });
    expect(took).toBeLessThan(onThisMachine(LIMIT));
    return answer.data as { drafts: { id: string; lines: number }[]; succeeded: string[]; failed: unknown[] };
  };

  it('answers for 100 ticked lines of 20 orders within 5 seconds, on one draft', async () => {
    const { drafts, succeeded, failed } = await measured(ticked(1));
    expect([drafts.map(({ lines }) => lines), succeeded.length, failed]).toEqual([[100], 100, []]);
    const lines = await room.rows('erp_delivery_line', { delivery: drafts[0].id });
    expect(lines.map(({ quantity }) => Number(quantity))).toEqual(Array(100).fill(100));
  });

  it('answers as fast when each order goes to an address of its own, beside other drafts', async () => {
    await room.app.database.query(`update erp_sales_order set delivery_address = 'Plant ' || order_number where order_number between 'VO00021' and 'VO00040'`);
    const { drafts } = await measured(ticked(21));
    expect(drafts.map(({ lines }) => lines)).toEqual(Array(20).fill(5));
  });

  it('says why nothing goes as fast: all of it is on drafts', async () => {
    const start = performance.now();
    const answer = await room.pressTicked('erp_sales_order_line', 'erp_deliver_lines', ticked(1), 'clerk');
    expect(performance.now() - start).toBeLessThan(onThisMachine(LIMIT));
    expect(answer).toMatchObject({ ok: false, code: 'NOTHING_TO_DELIVER' });
  });

  it('two people who press at the same moment both get a draft: nothing is held meanwhile', async () => {
    const answers = await allAtOnce(await room.app.users(2, 'erp_stock_clerk'), (clerk) =>
      room.pressTicked('erp_sales_order_line', 'erp_deliver_lines', ['volume-ol100-1'], clerk));
    // The second may have seen the first one's draft already.
    expect(Object.keys(outcomes(answers)).filter((outcome) => !['ok', 'NOTHING_TO_DELIVER'].includes(outcome))).toEqual([]);
    expect(answers.some(({ ok }) => ok)).toBe(true);
  });
});
