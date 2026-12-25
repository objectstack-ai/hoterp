import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { confirming } from '../../orders/confirming/acts';
import { openBilling, type Billing } from './acts';

/** The examples of docs/stages/03/examples.md about what an order says of its tax and deposit, through to the bill: rules 31, 32, 51, 53 and 61. */
describe('Tax and deposit from the order to the bill', () => {
  let office: Billing;
  let acts: ReturnType<typeof confirming>;
  beforeAll(async () => {
    office = await openBilling();
    acts = confirming(office);
  });
  afterAll(() => office?.close());
  beforeEach(() => office.empty());
  afterEach(async () => {
    await office.billsAddUp();
    await office.ordersAddUp();
  });

  type Order = { id: string; lines: string[] };
  /** Total, tax and total with tax of an order. */
  const shown = async ({ id }: { id: string }) => {
    const { total, tax, total_with_tax } = await acts.head('sales', { id });
    return [total, tax, total_with_tax].map(Number);
  };
  const deposit = async ({ id }: { id: string }) => Number((await acts.head('sales', { id })).deposit_amount);
  const change = (order: Order, values: Record<string, unknown>) => office.call('sales', 'PATCH', `/data/erp_sales_order_line/${order.lines[0]}`, values);
  const changed = async (order: Order, values: Record<string, unknown>) => expect(await change(order, values)).toMatchObject({ ok: true });
  const giveRate = (object: 'erp_customer' | 'erp_item', code: string, rate: string | null) => office.call('masterData', 'PATCH', `/data/${object}/${office.idOf(code)}`, { tax_rate: rate && office.idOf(rate) });
  const retire = (rate: string) => office.call('accountsManager', 'PATCH', `/data/erp_tax_rate/${office.idOf(rate)}`, { active: false });

  it('EX-03-162 A tax rate that is no longer used', async () => {
    const [old, now] = [await office.rate(19, 'VAT 19'), await office.rate(16, 'VAT 16')];
    for (const [object, code] of [['erp_customer', 'NORTH'], ['erp_item', 'DESK']] as const) expect(await giveRate(object, code, old)).toMatchObject({ ok: true });
    const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 10, price: 180 }] });
    expect(await retire(old)).toMatchObject({ status: 409, message: 'VAT 19 stays active while master data names it, inactive records included. Customers with it: 1. Suppliers: 0. Items: 1. Give them another tax rate first.' });
    for (const [object, code] of [['erp_customer', 'NORTH'], ['erp_item', 'DESK']] as const) expect(await giveRate(object, code, now)).toMatchObject({ ok: true });
    expect(await retire(old)).toMatchObject({ ok: true });
    await office.delivered(order.lines[0], 10);
    expect(await office.sums(await office.billed(order))).toEqual([1800, 342, 2142]);
    const { data: copy } = await acts.did('sales', 'copy', order);
    expect(await shown(copy)).toEqual([1800, 288, 2088]);
  });

  describe('EX-03-169 A line that keeps a rate that is no longer used', () => {
    it.each([['keeps it', false, [3600, 684, 4284]], ['has none once it is emptied', true, [3600, 0, 3600]]] as const)('%s', async (_, emptied, sums) => {
      const old = await office.rate(19, 'VAT 19');
      const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 10, price: 180, tax: old }] });
      expect(await retire(old)).toMatchObject({ ok: true });
      await acts.did('sales', 'reopen', order);
      await changed(order, { quantity: 20 });
      if (emptied) await changed(order, { tax_rate: null });
      await acts.did('sales', 'confirm', order);
      expect(await shown(order)).toEqual(sums);
      await office.delivered(order.lines[0], 20);
      expect(await office.sums(await office.billed(order))).toEqual(sums);
    });

    it('can go back to it, also before anything is billed, and to no other that is inactive', async () => {
      const [old, older, now] = [await office.rate(19, 'VAT 19'), await office.rate(18, 'VAT 18'), await office.rate(16, 'VAT 16')];
      const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 10, price: 180, tax: old }] });
      for (const rate of [old, older]) expect(await retire(rate)).toMatchObject({ ok: true });
      await acts.did('sales', 'reopen', order);
      for (const slip of [office.idOf(now), null]) {
        await changed(order, { tax_rate: slip });
        expect(await change(order, { tax_rate: office.idOf(older) })).toMatchObject({ status: 409, message: 'VAT 18 is inactive. Choose another tax rate.' });
        await changed(order, { tax_rate: office.idOf(old) });
      }
      await acts.did('sales', 'confirm', order);
      expect(await shown(order)).toEqual([1800, 342, 2142]);
    });

    it('nor has it any when it is settled outside', async () => {
      const old = await office.rate(19, 'VAT 19');
      const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 10, price: 180, tax: old }] });
      await acts.did('sales', 'reopen', order);
      await changed(order, { tax_rate: null });
      await acts.did('sales', 'confirm', order);
      await office.delivered(order.lines[0], 10);
      // NORTH has a rate by now, which only the line of an order from before the tax would take.
      expect(await giveRate('erp_customer', 'NORTH', old)).toMatchObject({ ok: true });
      const [draft] = await office.made(office.settle(order.lines));
      expect(await office.sums(draft)).toEqual([1800, 0, 1800]);
    });
  });

  describe('EX-03-170 Typed, and never confirmed', () => {
    const typed = async () => {
      const order = await office.ordered({ deposit_percent: 30, lines: [{ item: 'DESK', quantity: 10, price: 180 }] });
      await office.delivered(order.lines[0], 10);
      expect(await deposit(order)).toBe(540);
      await acts.did('sales', 'reopen', order);
      await changed(order, { price: 200 });
      expect([await shown(order), await deposit(order)]).toEqual([[2000, 0, 2000], 540]);
      await acts.did('sales', 'close', order);
      expect([await shown(order), await deposit(order)]).toEqual([[2000, 0, 2000], 540]);
      const [draft] = await office.made(office.bill(order));
      expect(await office.lines(draft)).toEqual([[10, 'H87', 180, 1800]]);
      return { order, draft };
    };

    it('the order shows what is typed, and its deposit and its bill go by what was confirmed', async () => {
      const { order, draft } = await typed();
      await acts.did('sales', 'reopen', order);
      expect(await deposit(order)).toBe(540);
      await acts.did('sales', 'confirm', order);
      expect([await shown(order), await deposit(order)]).toEqual([[2000, 0, 2000], 600]);
      const refused = await office.postBill(draft);
      expect(refused).toMatchObject({ status: 409, code: 'BILL_NOT_POSTED' });
      expect(refused.message).toMatch(/Line 1\b/);
      expect(await office.call('accounts', 'DELETE', `/data/erp_sales_bill/${draft.id}`)).toMatchObject({ ok: true });
      const bill = await office.billed(order);
      expect(await office.lines(bill)).toEqual([[10, 'H87', 200, 2000]]);
    });

    it('and in another case the draft is posted while the order is closed', async () => {
      const { draft } = await typed();
      expect(await office.sums(await office.posted(draft))).toEqual([1800, 0, 1800]);
    });
  });

  it('EX-03-171 A tax rate typed before the bill', async () => {
    const [twenty, five] = [await office.rate(20), await office.rate(5)];
    const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 10, price: 100, tax: twenty }] });
    await office.delivered(order.lines[0], 4);
    await acts.did('sales', 'reopen', order);
    await changed(order, { tax_rate: office.idOf(five) });
    await acts.did('sales', 'close', order);
    expect(await office.sums(await office.billed(order))).toEqual([400, 80, 480]);
    await acts.did('sales', 'reopen', order);
    const before = await acts.head('sales', order);
    expect(await acts.act('sales', 'confirm', order)).toMatchObject({ status: 409, code: 'LINE_KEEPS_TAX_RATE', message: expect.stringMatching(/Line 1 .*20 percent/) });
    expect(await acts.head('sales', order)).toEqual(before);
    await changed(order, { tax_rate: office.idOf(twenty) });
    await acts.did('sales', 'confirm', order);
    await office.delivered(order.lines[0], 6);
    expect(await office.sums(await office.billed(order))).toEqual([600, 120, 720]);
    expect(await office.owes()).toBe(1200);
  });
});
