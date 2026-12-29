import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runCosts } from '../costs/costs-office';
import { day } from '../fixtures/stock-company';
import { loadVolume } from '../fixtures/volume';
import { onThisMachine } from '../kit/in-time';
import { loadBills } from '../trials/costs/bills';

const ITEMS = 1_000;

/**
 * *Billed, Not Here on a Day*, for a day long ago: everything that came and was billed since has to be looked at, and it must not all be worked out. With a tenth of the volume of
 * test/trials/costs/margins.test.ts, so 100,000 ledger rows and 20,000 bills. Loading it takes less than a minute.
 */
describe('Billed, not here on a day long ago', () => {
  let room: Awaited<ReturnType<typeof runCosts>>;
  beforeAll(async () => {
    room = await runCosts('test/trials/costs/no-costing.config.ts');
    await loadVolume(room.app, ITEMS);
    await loadBills(room.app);
    // Goods come every 20 days, the last ones 11 days ago, and each supplier billed them 5 days before. The last ones of 500 items are not billed.
    await room.app.database.query("update erp_purchase_bill set bill_date = bill_date - 5 where id like 'volume-%'");
  }, 300_000);
  afterAll(() => room?.close());

  it.each([
    ['today', 0, 0],
    ['before the last goods came', 14, 500],
    ['94 days ago', 94, ITEMS],
    ['two days after the first bill', 194, ITEMS],
  ])('%s', async (_what, ago, items) => {
    const start = performance.now();
    const answer = await room.call('accountsManager', 'POST', '/actions/erp_value_ledger/erp_billed_not_here_on', { params: { day: day(-ago) } });
    const took = performance.now() - start;
    expect(answer.ok, answer.message).toBe(true);
    // 20 of each item in each of 5 warehouses, at 2.00.
    const { total, suppliers, goods } = answer.data;
    expect([total, suppliers.reduce((lines: number, supplier: { lines: number }) => lines + supplier.lines, 0), goods.length]).toEqual([`${(items * 5 * 20 * 2).toFixed(2)} USD`, items * 5, items ? 200 : 0]);
    // The design names no time for this list: 4 s is a limit of this test.
    expect(took).toBeLessThan(onThisMachine(4_000));
  });
});
