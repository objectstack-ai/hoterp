import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Answer } from '../kit/app';
import { billing } from '../money/bills/acts';
import { billingFromSuppliers, runBillingFromSuppliers } from '../money/bills/supplier-acts';
import { goods } from '../orders/goods/acts';

/** Card 6 of stage 3: a supplier's bill of 20 lines is posted within a second, and one of 500 within 15. */
describe("A supplier's bill of many lines, on PostgreSQL", () => {
  const start = async () => {
    const office = await runBillingFromSuppliers();
    return { ...office, ...goods(office), billsAddUp: billing(office).billsAddUp, ...billingFromSuppliers(office) };
  };
  let office: Awaited<ReturnType<typeof start>>;
  let items: string[];
  beforeAll(async () => {
    office = await start();
    items = await many('masterData', 'erp_item', Array.from({ length: 500 }, (_, i) => ({ code: `FAST-${i}`, name: `Fast ${i}`, base_unit: 'H87', decimals: 0 })));
  }, 300_000);
  afterAll(() => office?.close());

  const many = async (by: 'masterData' | 'clerk' | 'purchasing', object: string, rows: Record<string, unknown>[]) => {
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
  /** An order with so many lines, each of another item, all of it received. */
  const received = async (count: number) => {
    const { id } = await office.draftOrder('purchase', { with: 'MILL', lines: [] });
    const lines = await many('purchasing', 'erp_purchase_order_line', items.slice(0, count).map((item) => ({ purchase_order: id, item, warehouse: office.idOf('MAIN'), quantity: 2, price: 3, tax_rate: office.idOf('20 percent') })));
    expect(await office.press('erp_purchase_order', 'erp_confirm_purchase_order', id, 'purchasing')).toMatchObject({ ok: true });
    const saved = await office.draftGoods('purchase', { with: 'MILL', lines: [] });
    await many('clerk', 'erp_purchase_receipt_line', lines.map((order_line) => ({ purchase_receipt: saved.id, order_line, quantity: 2 })));
    expect(await office.postGoods('purchase', saved)).toMatchObject({ ok: true });
    return { id };
  };

  it('is made, accepted, posted, paid and reversed in time', async () => {
    await office.rate(20);
    const measured: Record<string, number> = {};
    // The first press of each button is slower, and nobody but the first of the day waits for it.
    for (const [count, name] of [[20, 'warming up'], [20, 'twenty'], [500, 'five hundred']] as const) {
      const order = await received(count);
      const bill = await timed(() => office.bill(order));
      const [draft] = bill.answer.data.drafts as { id: string }[];
      // One line is dearer than the order, so that all of them are compared twice.
      expect(await office.editBillLine((await office.billLines(draft))[0].id, { price: 4 })).toMatchObject({ ok: true });
      await office.withPaper(draft);
      const accept = await timed(() => office.accept(draft));
      const post = await timed(() => office.postBill(draft));
      expect(await office.sums(draft)).toEqual([6 * count + 2, 1.2 * count + 0.4, 7.2 * count + 2.4].map((amount) => Math.round(amount * 100) / 100));
      const pay = await timed(async () => office.pay([(await office.rows('erp_payable', { source_record: draft.id }))[0].id]));
      const reverse = await timed(() => office.reverseBill(draft));
      Object.assign(measured, Object.fromEntries(Object.entries({ bill, accept, post, pay, reverse }).map(([what, { took }]) => [`${name}: ${what}`, took])));
    }
    console.log(Object.entries(measured).map(([what, took]) => `${what} ${Math.round(took)} ms`).join('\n'));
    for (const what of ['bill', 'post']) expect(measured[`twenty: ${what}`], what).toBeLessThan(1_000);
    for (const what of ['bill', 'accept', 'post', 'pay', 'reverse']) expect(measured[`five hundred: ${what}`], what).toBeLessThan(15_000);
    await office.billsAddUp();
  }, 300_000);
});
