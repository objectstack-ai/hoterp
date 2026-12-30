import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import type { Answer } from '../kit/app';
import { runCrediting } from '../money/credits/acts';

/** Cards 3 and 4 of stage 3: a bill or a credit of 20 lines is posted within a second, and one of 500 within 15. */
describe('A bill of many lines, on PostgreSQL', () => {
  let office: Awaited<ReturnType<typeof runCrediting>>;
  let items: string[];
  beforeAll(async () => {
    office = await runCrediting();
    items = await many('masterData', 'erp_item', Array.from({ length: 500 }, (_, i) => ({ code: `FAST-${i}`, name: `Fast ${i}`, base_unit: 'H87', decimals: 0 })));
    const receipt = await office.draft({ type: 'receipt', reason: 'opening_stock', to: 'MAIN', lines: [] });
    await many('clerk', 'erp_stock_movement_line', items.map((item) => ({ stock_movement: receipt.id, item, quantity: 100 })));
    expect(await office.post(receipt.id, 'manager')).toMatchObject({ ok: true });
  }, 300_000);
  afterAll(() => office?.close());

  const many = async (by: 'masterData' | 'clerk' | 'sales' | 'accountsManager', object: string, rows: Record<string, unknown>[]) => {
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
    const { id } = await office.draftOrder('sales', { with: 'NORTH', currency: 'EUR', lines: [] });
    const lines = await many('sales', 'erp_sales_order_line', items.slice(0, count).map((item) => ({ sales_order: id, item, warehouse: office.idOf('MAIN'), quantity: 2, price: 3, tax_rate: office.idOf('20 percent') })));
    expect(await office.press('erp_sales_order', 'erp_confirm_sales_order', id, 'sales')).toMatchObject({ ok: true });
    const saved = await office.draftGoods('sales', { with: 'NORTH', lines: [] });
    await many('clerk', 'erp_delivery_line', lines.map((order_line) => ({ delivery: saved.id, order_line, quantity: 2 })));
    expect(await office.postGoods('sales', saved)).toMatchObject({ ok: true });
    return { id, delivery: saved.id };
  };

  it('is made, posted and reversed in time', async () => {
    await office.rate(20);
    const { id: rate } = await office.exchange('EUR', 0.8, day(-10));
    const measured: Record<string, number> = {};
    // The first press of each button is slower, and nobody but the first of the day waits for it.
    for (const [count, name] of [[20, 'warming up'], [20, 'twenty'], [500, 'five hundred']] as const) {
      const order = await delivered(count);
      const bill = await timed(() => office.bill(order));
      const [draft] = bill.answer.data.drafts as { id: string }[];
      // Rule 55: the draft and its lines take a rate that was corrected.
      const corrected = count === 500 ? 0.5 : 0.8;
      expect(await office.call('accountsManager', 'PATCH', `/data/sys_exchange_rate/${rate}`, { rate: corrected })).toMatchObject({ ok: true });
      // A long bill is saved as fast when much was deleted: nothing on it may make the platform look through the recycle bin for each line.
      if (count === 500) {
        const gone = await many('accountsManager', 'erp_bill_category', Array.from({ length: 2_000 }, (_, i) => ({ name: `Gone ${i}` })));
        for (let i = 0; i < gone.length; i += 100)
          expect(await office.call('accountsManager', 'POST', '/batch', { operations: gone.slice(i, i + 100).map((id) => ({ object: 'erp_bill_category', action: 'delete', id })), atomic: true })).toMatchObject({ ok: true });
      }
      const save = await timed(() => office.editBill(draft, { note: 'Saved once more' }));
      expect(new Set((await office.billLines(draft)).map((line) => Number(line.company_amount)))).toEqual(new Set([6 / corrected]));
      const post = await timed(() => office.postBill(draft));
      expect(await office.sums(draft)).toEqual([6 * count, 1.2 * count, 7.2 * count]);
      // On a credit for the price only, each line waits for its own, and none is written again for another.
      const [prices] = (await timed(() => office.creditBill(draft, true))).answer.data.drafts as { id: string }[];
      const [first] = await office.billLines(prices);
      const change = await timed(() => office.editBillLine(first.id, { price: 1 }));
      expect(await office.sums(prices)).toEqual([1, 0.2, 1.2]);
      const remove = await timed(() => office.call('accounts', 'DELETE', `/data/erp_sales_bill/${prices.id}`));
      // All of it comes back, and is credited.
      await office.cameBack('sales', { id: order.delivery });
      const credit = await timed(() => office.credit(order));
      const [credits] = credit.answer.data.drafts as { id: string }[];
      const postCredit = await timed(() => office.postBill(credits));
      expect(await office.sums(credits)).toEqual([6 * count, 1.2 * count, 7.2 * count]);
      const reverseCredit = await timed(() => office.reverseBill(credits));
      const reverse = await timed(() => office.reverseBill(draft));
      Object.assign(measured, { [`${name}: bill`]: bill.took, [`${name}: save with another rate`]: save.took, [`${name}: post`]: post.took, [`${name}: reverse`]: reverse.took });
      Object.assign(measured, { [`${name}: change a line of a credit`]: change.took, [`${name}: delete a draft`]: remove.took, [`${name}: credit`]: credit.took, [`${name}: post the credit`]: postCredit.took, [`${name}: reverse the credit`]: reverseCredit.took });
    }
    console.log(Object.entries(measured).map(([what, took]) => `${what} ${Math.round(took)} ms`).join('\n'));
    expect(measured['twenty: post']).toBeLessThan(1_000);
    for (const what of ['bill', 'credit', 'post the credit']) expect(measured[`twenty: ${what}`], what).toBeLessThan(1_000);
    expect(measured['five hundred: change a line of a credit']).toBeLessThan(2_000);
    for (const what of ['bill', 'save with another rate', 'post', 'credit', 'post the credit', 'reverse the credit', 'reverse', 'delete a draft']) expect(measured[`five hundred: ${what}`], what).toBeLessThan(15_000);
    await office.billsAddUp();
  }, 420_000);
});
