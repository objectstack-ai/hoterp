import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Answer } from '../kit/app';
import { billing, runBilling } from '../money/bills/acts';
import { goods } from '../orders/goods/acts';

/** Card 3 of stage 3: a bill of 20 lines is posted within a second, and one of 500 within 15. */
describe('A bill of many lines, on PostgreSQL', () => {
  const start = async () => {
    const office = await runBilling();
    const { delivered: _, ...moving } = goods(office);
    return { ...office, ...moving, ...billing(office) };
  };
  let office: Awaited<ReturnType<typeof start>>;
  let items: string[];
  beforeAll(async () => {
    office = await start();
    items = await many('masterData', 'erp_item', Array.from({ length: 500 }, (_, i) => ({ code: `FAST-${i}`, name: `Fast ${i}`, base_unit: 'H87', decimals: 0 })));
    const receipt = await office.draft({ type: 'receipt', reason: 'opening_stock', to: 'MAIN', lines: [] });
    await many('clerk', 'erp_stock_movement_line', items.map((item) => ({ stock_movement: receipt.id, item, quantity: 100 })));
    expect(await office.post(receipt.id, 'manager')).toMatchObject({ ok: true });
  }, 300_000);
  afterAll(() => office?.close());

  const many = async (by: 'masterData' | 'clerk' | 'sales', object: string, rows: Record<string, unknown>[]) => {
    const ids: string[] = [];
    for (let i = 0; i < rows.length; i += 100) {
      const answer = await office.call(by, 'POST', '/batch', { operations: rows.slice(i, i + 100).map((data) => ({ object, action: 'create', data })), atomic: true });
      expect(answer).toMatchObject({ ok: true });
      ids.push(...answer.data.results.map((one: { id?: string; data?: { id: string } }) => one.id ?? one.data!.id));
    }
    return ids;
  };
  const timed = async (press: () => Promise<Answer>) => {
    const begun = performance.now();
    const answer = await press();
    expect(answer).toMatchObject({ ok: true });
    return { answer, took: performance.now() - begun };
  };
  /** An order with so many lines, each of another item, all of it delivered. */
  const delivered = async (count: number) => {
    const { id } = await office.draftOrder('sales', { with: 'NORTH', lines: [] });
    const lines = await many('sales', 'erp_sales_order_line', items.slice(0, count).map((item) => ({ sales_order: id, item, warehouse: office.idOf('MAIN'), quantity: 2, price: 3, tax_rate: office.idOf('20 percent') })));
    expect(await office.press('erp_sales_order', 'erp_confirm_sales_order', id, 'sales')).toMatchObject({ ok: true });
    const saved = await office.draftGoods('sales', { with: 'NORTH', lines: [] });
    await many('clerk', 'erp_delivery_line', lines.map((order_line) => ({ delivery: saved.id, order_line, quantity: 2 })));
    expect(await office.postGoods('sales', saved)).toMatchObject({ ok: true });
    return { id };
  };

  it('is made, posted and reversed in time', async () => {
    await office.rate(20);
    const measured: Record<string, number> = {};
    // The first press of each button is slower, and nobody but the first of the day waits for it.
    for (const [count, name] of [[20, 'warming up'], [20, 'twenty'], [500, 'five hundred']] as const) {
      const order = await delivered(count);
      const bill = await timed(() => office.bill(order));
      const [draft] = bill.answer.data.drafts as { id: string }[];
      const post = await timed(() => office.postBill(draft));
      expect(await office.sums(draft)).toEqual([6 * count, 1.2 * count, 7.2 * count]);
      const reverse = await timed(() => office.reverseBill(draft));
      Object.assign(measured, { [`${name}: bill`]: bill.took, [`${name}: post`]: post.took, [`${name}: reverse`]: reverse.took });
    }
    console.log(Object.entries(measured).map(([what, took]) => `${what} ${Math.round(took)} ms`).join('\n'));
    expect(measured['twenty: post']).toBeLessThan(1_000);
    expect(measured['twenty: bill']).toBeLessThan(1_000);
    for (const what of ['bill', 'post', 'reverse']) expect(measured[`five hundred: ${what}`], what).toBeLessThan(15_000);
    await office.billsAddUp();
  }, 300_000);
});
