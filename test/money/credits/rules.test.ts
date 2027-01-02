import { QuickJSScriptRunner } from '@objectstack/runtime';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { day, UNITS } from '../../fixtures/stock-company';
import { goods } from '../../orders/goods/acts';
import { openCrediting, type CreditOffice } from './acts';

/** What docs/stages/03/design.md says of credits to customers beside its examples, rules 56 to 59: what is refused and why, and that whatever is refused writes nothing. */
describe('Credits to customers, refused and allowed', () => {
  let office: CreditOffice;
  beforeAll(async () => {
    office = await openCrediting();
  });
  afterAll(() => office?.close());
  beforeEach(() => office.empty());
  afterEach(async () => {
    await office.billsAddUp();
    await office.ordersAddUp();
  });

  type Document = { id: string };
  /** Posting is refused for this reason, and leaves a draft that nobody owes. */
  const refused = async (bill: Document, reason: string | RegExp) => {
    const before = await office.rows('erp_receivable');
    const answer = await office.postBill(bill);
    expect(answer).toMatchObject({ status: 409, code: 'BILL_NOT_POSTED' });
    if (typeof reason === 'string') expect(answer.message).toContain(reason);
    else expect(answer.message).toMatch(reason);
    expect((await office.head(bill)).status).toBe('draft');
    expect(await office.rows('erp_receivable')).toEqual(before);
  };
  const numberOf = async (bill: Document) => (await office.head(bill)).bill_number as string;
  /** DESK that SOUTH, or somebody who pays in EUR, was billed for. */
  const soldTo = async (others: { with?: string; currency?: string }) => {
    const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 2, price: 100 }], ...others });
    const delivery = await office.delivered(order.lines[0], 2, { with: others.with ?? 'NORTH' });
    return { order, delivery, bill: await office.billed(order) };
  };

  describe('Post', () => {
    it('names every line that is wrong, and why', async () => {
      const { line, bill } = await office.sold();
      const [gone, late, south] = [await office.sold(2), await office.sold(2), await soldTo({ with: 'SOUTH' })];
      await office.reversed(gone.bill);
      await office.exchange('EUR', 0.9, day(-9));
      const euro = await soldTo({ currency: 'EUR' });
      const lineOf = async (of: Document) => (await office.billLines(of))[0].id;
      const wrong = [
        [{ order_line: line, quantity: 1 }, /a credit gives back goods only by the line of the bill/],
        [{ category: null, price: 5 }, /choose a category/],
        [{ credited_line: await lineOf(bill), price_only: true, quantity: 1 }, /enter a price/],
        [{ credited_line: await lineOf(gone.bill), price_only: true, price: 5 }, `${await numberOf(gone.bill)} is not posted, or has been reversed`],
        [{ credited_line: await lineOf(south.bill), price_only: true, price: 5 }, `${await numberOf(south.bill)} is a bill for South, and SB-\\d+ is for North`],
        [{ credited_line: await lineOf(euro.bill), price_only: true, price: 5 }, `${await numberOf(euro.bill)} is in EUR, and SB-\\d+ is in USD`],
        [{ credited_line: await lineOf(late.bill), price_only: true, price: 5 }, `${await numberOf(late.bill)} is dated ${day()}. Its credit cannot be dated earlier`],
      ] as const;
      // A refusal names a few lines and says how many more there are, so they come by twos after a line that is right.
      for (let i = 0; i < wrong.length; i += 2) {
        const some = wrong.slice(i, i + 2);
        const credit = await office.draftSalesBill({ kind: 'credit', ...(i === 6 ? { bill_date: day(-1) } : {}), lines: [{ price: 5 }, ...some.map(([one]) => one)] });
        for (const [n, [, why]] of some.entries()) await refused(credit, new RegExp(`Line ${n + 2}: .*${typeof why === 'string' ? why : why.source}`));
      }
    }, 60_000);

    it('takes a line of another bill, and one for the price only, on a credit alone: on a bill its goods would stay to bill', async () => {
      const { bill } = await office.sold();
      const [{ id }] = await office.billLines(bill);
      const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 10, price: 180 }] });
      await office.delivered(order.lines[0], 10);
      const [draft] = await office.made(office.bill(order));
      const [line] = await office.billLines(draft);
      for (const change of [{ credited_line: id }, { price_only: true }])
        expect(await office.editBillLine(line.id, change)).toMatchObject({ ok: false, message: 'Credited Line and Price Only are for the lines of a credit. Leave both empty here.' });
      await office.posted(draft);
      expect(await office.progress(order.lines[0])).toEqual({ billed: 10, to_bill: 0 });
    });

    it('waits for an order that is being changed, and takes one that is closed', async () => {
      const { order, delivery } = await office.sold();
      await office.back(delivery, 2);
      const [credit] = await office.made(office.credit(order));
      await office.did('sales', 'reopen', order);
      await refused(credit, `${order.number} is being changed`);
      await office.did('sales', 'confirm', order);
      await office.did('sales', 'close', order);
      expect(await office.sums(await office.posted(credit))).toEqual([360, 0, 360]);
    });

    it('gives back no more pieces than the line of the bill still has, though others have come back', async () => {
      const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 10, price: 180 }] });
      const first = await office.delivered(order.lines[0], 4);
      const bill = await office.billed(order);
      const second = await office.delivered(order.lines[0], 6);
      await office.billed(order);
      await office.back(first, 4);
      await office.back(second, 6);
      await refused(await office.draftCredit(bill, [{ quantity: 5 }]), `Line 1: 5 DESK are too many. 4 are still billed on line 1 of ${await numberOf(bill)}`);
      // Two lines of one credit take from the same line.
      await refused(await office.draftCredit(bill, [{ quantity: 3 }, { quantity: 2 }]), /Line 1, 2: 5 DESK are too many/);
      expect(await office.sums(await office.posted(await office.draftCredit(bill, [{ quantity: 3 }, { quantity: 1 }])))).toEqual([720, 0, 720]);
    });

    it('rule 51: refuses a quantity that does not come out as the line is saved, and once more when a program wrote it', async () => {
      const { delivery, bill } = await office.sold(5);
      await office.back(delivery, 3);
      const credit = await office.draftCredit(bill, [{ quantity: 2 }]);
      const [line] = await office.billLines(credit);
      const half = { ok: false, message: 'Line 1: DESK is kept in whole numbers, so 1.5 is not possible.' };
      expect(await office.editBillLine(line.id, { quantity: 1.5 })).toMatchObject(half);
      await office.write('erp_sales_bill_line', { id: line.id, quantity: 1.5 });
      expect(await office.postBill(credit)).toMatchObject(half);
      await office.write('erp_sales_bill_line', { id: line.id, quantity: 2 });
      await office.posted(credit);
    });

    it('has enough left on its own date and on every later day', async () => {
      const { bill } = await office.sold(10, { on: day(-10) });
      const undone = await office.posted(await office.draftCredit(bill, [{ price: 1000 }], { bill_date: day(-8) }));
      await office.reversed(undone, day(-3));
      const credit = await office.draftCredit(bill, [{ price: 1000 }], { bill_date: day(-6) });
      await refused(credit, `on ${day(-4)}, more would be credited than line 1 of ${await numberOf(bill)} had left`);
      await office.dated(credit, day(-3));
      await office.posted(credit);
      expect(await office.owes()).toBe(800);
      // A day before both, on which nothing had been credited yet: later there is too little.
      await office.posted(await office.draftCredit(bill, [{ price: 800 }]));
      await refused(await office.draftCredit(bill, [{ price: 1 }], { bill_date: day(-9) }), /1\.00 is too much. 0\.00 is left/);
    });

    it('credits a service, and goods sold without an order, with Price Only', async () => {
      const order = await office.ordered({ lines: [{ item: 'ASSEMBLY', quantity: 2, price: 50 }] });
      await office.delivered(order.lines[0], 2, { warehouse: null });
      const bill = await office.billed(order);
      await refused(await office.draftCredit(bill, [{ quantity: 1 }]), /Line 1: ASSEMBLY is credited with Price Only/);
      expect(await office.sums(await office.posted(await office.draftCredit(bill, [{ price: 30 }])))).toEqual([30, 0, 30]);

      await office.receive('MAIN', [{ item: 'DESK', quantity: 3 }]);
      const goods = await office.issue('MAIN', [{ item: 'DESK', quantity: 3 }], { customer: office.idOf('NORTH') });
      const [draft] = await office.made(office.billGoods(goods));
      const [line] = await office.billLines(draft);
      expect(await office.editBillLine(line.id, { price: 100 })).toMatchObject({ ok: true });
      await office.posted(draft);
      await refused(await office.draftCredit(draft, [{ quantity: 1 }]), /Line 1: DESK is credited with Price Only/);
      await office.posted(await office.draftCredit(draft, [{ price: 100 }]));
      expect(await office.owes()).toBe(270);
    });
  });

  describe('Rule 56: what a credit comes to', () => {
    it('gives an amount without a bill, with a category and a tax rate', async () => {
      const goodwill = await office.draftSalesBill({ kind: 'credit', lines: [{ price: 40, tax: await office.rate(20) }, { quantity: -1, price: 10, tax: null }] });
      expect(await office.sums(await office.posted(goodwill))).toEqual([30, 8, 38]);
      expect(await office.owes()).toBe(-38);
      await office.reversed(goodwill);
      expect(await office.owes()).toBe(0);
    });

    it('refuses a total below zero, and a line that comes to nothing', async () => {
      await refused(await office.draftSalesBill({ kind: 'credit', lines: [{ price: 5 }, { quantity: -1, price: 6 }] }), /The total is -1\.00/);
      await refused(await office.draftSalesBill({ kind: 'credit', lines: [{ price: 5 }, { price: 0 }] }), /Line 2: it comes to nothing/);
      const { bill } = await office.sold();
      await refused(await office.draftCredit(bill, [{ price: 0 }]), /Line 1: it comes to nothing/);
    });

    it('takes back goods that were billed at nothing, without an open item', async () => {
      const { order, line, delivery } = await office.sold(3, { price: 0 });
      await office.back(delivery, 2);
      expect(await office.sums(await office.credited(order))).toEqual([0, 0, 0]);
      expect((await office.progress(line)).billed).toBe(1);
      expect(await office.openItems()).toEqual([]);
    });
  });

  describe('Credit', () => {
    it('leaves out what other drafts hold, and says so', async () => {
      const { order, line, delivery, bill } = await office.sold();
      await office.back(delivery, 2);
      const [first] = await office.made(office.credit(order));
      const again = await office.credit(order);
      expect(again).toMatchObject({ status: 409, code: 'NOTHING_TO_CREDIT' });
      expect(again.message).toContain(`Already on these drafts: ${await numberOf(first)}`);
      expect((await office.creditBill(bill)).message).toContain(await numberOf(first));

      // One more comes back. The new draft is for that one, on ticked lines as on the order.
      await office.back(delivery, 1);
      const [second] = await office.made(office.credit([line]));
      expect((await office.billLines(second)).map(({ base_quantity }) => Number(base_quantity))).toEqual([1]);
      await office.posted(first);
      await office.posted(second);
      expect((await office.progress(line)).billed).toBe(7);
      expect(await office.toCredit(line)).toBe(0);
    });

    it('takes the newest bill first, and Post stops the second of two drafts', async () => {
      const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 10, price: 180 }] });
      await office.delivered(order.lines[0], 4);
      const older = await office.billed(order);
      const delivery = await office.delivered(order.lines[0], 6);
      const newer = await office.billed(order);
      await office.back(delivery, 6);
      const [credit] = await office.made(office.credit(order));
      const [[line], [ofNewer]] = [await office.billLines(credit), await office.billLines(newer)];
      expect([line.credited_line, Number(line.base_quantity)]).toEqual([ofNewer.id, 6]);
      const other = await office.draftCredit(older, [{ quantity: 1 }]);
      await office.posted(credit);
      await refused(other, /At most 0 can be credited/);
    });

    it('goes from the latest date back, in whatever order the bills were entered (rule 58)', async () => {
      const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 10, price: 180 }] });
      const [line] = order.lines;
      const delivery = await office.delivered(line, 8, { date: day(-9) });
      const billed: Record<number, string> = {};
      for (const ago of [3, 0, 5, 1]) billed[ago] = (await office.billLines(await office.posted(await office.draftSalesBill({ bill_date: day(-ago), lines: [{ order_line: line, quantity: 2 }] }))))[0].id;
      await office.back(delivery, 5);
      const [credit] = await office.made(office.credit(order));
      expect((await office.billLines(credit)).map((credited) => [credited.credited_line, Number(credited.base_quantity)])).toEqual([[billed[0], 2], [billed[1], 2], [billed[3], 1]]);
    });

    it('takes from the bill it is pressed on, and names the draft that holds all of that bill', async () => {
      const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 10, price: 180 }] });
      const [line] = order.lines;
      const delivery = await office.delivered(line, 10);
      const older = await office.posted(await office.draftSalesBill({ lines: [{ order_line: line, quantity: 6 }] }));
      const newer = await office.billed(order);
      await office.back(delivery, 8);
      const quantities = async (credit: { id: string }) => (await office.billLines(credit)).map(({ base_quantity }) => Number(base_quantity));

      const [first] = await office.made(office.creditBill(newer));
      expect(await quantities(first)).toEqual([4]);
      // 4 more are to credit, but not on this bill.
      const again = await office.creditBill(newer);
      expect(again).toMatchObject({ status: 409, code: 'NOTHING_TO_CREDIT' });
      expect(again.message).toContain(`Already on these drafts: ${await numberOf(first)}`);
      const [second] = await office.made(office.credit(order));
      expect(await quantities(second)).toEqual([4]);
      expect((await office.billLines(second))[0].credited_line).toBe((await office.billLines(older))[0].id);
    });

    it('makes one draft for each customer and currency, and names the orders it passed over', async () => {
      await office.exchange('EUR', 0.9, day(-9));
      const [one, south, euro, open] = [await office.sold(3), await soldTo({ with: 'SOUTH' }), await soldTo({ currency: 'EUR' }), await office.sold(3)];
      for (const { delivery } of [one, south, euro, open]) await office.back(delivery, 1);
      await office.did('sales', 'reopen', open.order);
      const answer = await office.credit([one.order, south.order, euro.order, open.order]);
      expect(answer).toMatchObject({ ok: true });
      expect(answer.data.not_confirmed).toContain(open.order.number);
      expect(answer.data.drafts.map(({ party, currency, total }: Record<string, string>) => [party, currency, total])).toEqual([['North', 'EUR', '100.00'], ['North', 'USD', '180.00'], ['South', 'USD', '100.00']]);
    });

    it('names a bill on which something was deducted, and does not give that back', async () => {
      const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 2, price: 100 }] });
      const delivery = await office.delivered(order.lines[0], 2);
      const [draft] = await office.made(office.bill(order));
      expect(await office.addBillLine(draft, { category: office.idOf('Freight'), quantity: -1, price: 30 })).toMatchObject({ ok: true });
      await office.posted(draft);
      expect(await office.owes()).toBe(170);
      await office.back(delivery, 2);
      const answer = await office.credit(order);
      expect(answer.data.deductions).toContain(await numberOf(draft));
      expect(await office.sums(await office.posted(answer.data.drafts[0]))).toEqual([200, 0, 200]);
      expect(await office.owes()).toBe(-30);
    });

    it('on a posted bill proposes only what is to credit of its own goods', async () => {
      const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 10, price: 180 }] });
      const first = await office.delivered(order.lines[0], 4);
      const older = await office.billed(order);
      await office.delivered(order.lines[0], 6);
      await office.billed(order);
      const nothing = await office.creditBill(older);
      expect(nothing).toMatchObject({ status: 409, code: 'NOTHING_TO_CREDIT' });
      expect(nothing.message).toContain(await numberOf(older));
      expect(nothing.message).toContain('choose Price Only');
      await office.back(first, 1);
      const [credit] = await office.made(office.creditBill(older));
      const [[line], [billed]] = [await office.billLines(credit), await office.billLines(older)];
      expect([line.credited_line, Number(line.base_quantity)]).toEqual([billed.id, 1]);
      expect(await office.creditBill(credit)).toMatchObject({ ok: false, code: 'NOTHING_TO_CREDIT' });
      await office.posted(credit);
      expect(await office.creditBill(credit, true)).toMatchObject({ ok: false, code: 'NOTHING_TO_CREDIT', message: expect.stringMatching(/^Only a bill is credited, and \S+ is none\.$/) });
    });

    it('with Price Only makes a line for each line of the bill that has something left, for the user to say how much', async () => {
      const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 1, price: 100 }, { item: 'DESK', quantity: 1, price: 60 }, { item: 'DESK', quantity: 1, price: 0 }] });
      for (const line of order.lines) await office.delivered(line, 1);
      const bill = await office.billed(order);
      await office.posted(await office.draftCredit(bill, [{ line: 1, price: 100 }]));
      const [credit] = await office.made(office.creditBill(bill, true));
      const lines = await office.billLines(credit);
      expect(lines.map(({ credited_line, price_only, price }) => [credited_line, price_only, price ?? null])).toEqual([[(await office.billLines(bill))[1].id, true, null]]);
      await refused(credit, /Line 1: enter a price/);
      expect(await office.editBillLine(lines[0].id, { price: 15 })).toMatchObject({ ok: true });
      expect(await office.sums(await office.posted(credit))).toEqual([15, 0, 15]);
      expect((await office.progress(order.lines[1])).billed).toBe(1);
    });
  });

  describe('A draft', () => {
    it('has the goods, the price and the tax rate of the line it names, whatever is entered', async () => {
      const { bill } = await office.sold(10, { tax: await office.rate(20), discount: 10 });
      const credit = await office.draftCredit(bill, [{ quantity: 2 }]);
      const [line] = await office.billLines(credit);
      expect(await office.editBillLine(line.id, { price: 1, discount: 0, tax_rate: null })).toMatchObject({ ok: true });
      const [saved] = await office.billLines(credit);
      expect([Number(saved.price), Number(saved.discount), saved.tax_rate, saved.item]).toEqual([180, 10, line.tax_rate, office.idOf('DESK')]);
      expect(await office.sums(credit)).toEqual([324, 64.8, 388.8]);

      // Then it is only about the price: 100.00 is given back, and no goods.
      expect(await office.editBillLine(line.id, { price_only: true, quantity: 1, price: 100 })).toMatchObject({ ok: true });
      const [price] = await office.billLines(credit);
      expect([Number(price.amount), price.base_quantity ?? null, price.unit ?? null]).toEqual([100, null, null]);
      expect(await office.sums(credit)).toEqual([100, 20, 120]);
    });

    it('works out all its lines again when one of them changes, so the last one takes what is left', async () => {
      const { bill } = await office.sold(3, { price: 0.99, tax: await office.rate(7.25) });
      const credit = await office.draftCredit(bill, [{ quantity: 1 }, { quantity: 1 }, { quantity: 1 }]);
      const taxes = async () => (await office.billLines(credit)).map(({ tax }) => Number(tax));
      expect(await taxes()).toEqual([0.07, 0.08, 0.07]);
      const [first, second] = await office.billLines(credit);
      expect(await office.call('accounts', 'DELETE', `/data/erp_sales_bill_line/${first.id}`)).toMatchObject({ ok: true });
      expect(await taxes()).toEqual([0.07, 0.08]);
      expect(await office.sums(credit)).toEqual([1.98, 0.15, 2.13]);
      expect(await office.editBillLine(second.id, { quantity: 2 })).toMatchObject({ ok: true });
      expect(await office.sums(credit)).toEqual([2.97, 0.22, 3.19]);
    });

    it('comes to the same after its last line is deleted, whatever is changed or added then', async () => {
      const { bill } = await office.sold(3, { price: 0.99, tax: await office.rate(7.25) });
      const credit = await office.draftCredit(bill, [{ quantity: 1 }, { quantity: 1 }, { quantity: 1 }, { quantity: 1 }]);
      const remove = async (at: number) => expect(await office.call('accounts', 'DELETE', `/data/erp_sales_bill_line/${(await office.billLines(credit))[at].id}`)).toMatchObject({ ok: true });
      const sums = [2.97, 0.22, 3.19];
      await remove(3);
      expect(await office.sums(credit)).toEqual(sums);
      // The second line has the cent that is over. It is found only beside the first.
      const [, second] = await office.billLines(credit);
      expect(await office.editBillLine(second.id, { description: 'Scratched' })).toMatchObject({ ok: true });
      expect(await office.sums(credit)).toEqual(sums);
      await remove(2);
      await remove(1);
      expect(await office.sums(credit)).toEqual([0.99, 0.07, 1.06]);
      expect(await office.call('accounts', 'POST', '/data/erp_sales_bill_line', { sales_bill: credit.id, credited_line: second.credited_line, quantity: 1 })).toMatchObject({ ok: true });
      expect(await office.sums(credit)).toEqual([1.98, 0.15, 2.13]);
      expect((await office.billLines(credit)).map(({ tax }) => Number(tax))).toEqual([0.07, 0.08]);
    });
  });

  describe('Reverse', () => {
    it('of a credit is not dated on a day on which its goods were billed again', async () => {
      const { order, delivery } = await office.sold(10, { on: day(-10) });
      const back = await office.back(delivery, 2, { date: day(-8) });
      const [credit] = await office.made(office.credit(order));
      await office.dated(credit, day(-8));
      await office.posted(credit);
      expect(await office.reverseGoods('sales', back, { delivery_date: day(-6) })).toMatchObject({ ok: true });
      const [second] = await office.made(office.bill(order));
      await office.dated(second, day(-6));
      await office.posted(second);
      await office.reversed(second, day(-3));
      const answer = await office.reverseBill(credit, day(-5));
      expect(answer).toMatchObject({ status: 409, code: 'BILL_NOT_REVERSED' });
      expect(answer.message).toContain(day(-4));
      await office.reversed(credit, day(-3));
      expect(await office.owes()).toBe(1800);
    });

    it('of a credit prints the opposite of all its amounts, and what is left of the bill is there again', async () => {
      const { delivery, order, bill } = await office.sold(3, { price: 0.99, tax: await office.rate(7.25) });
      await office.back(delivery, 3);
      const credit = await office.credited(order);
      const reversal = await office.reversed(credit);
      expect(await office.sums(reversal)).toEqual([-2.97, -0.22, -3.19]);
      expect((await office.billLines(reversal)).map(({ tax }) => Number(tax))).toEqual([-0.22]);
      expect(await office.sums(await office.credited(order))).toEqual([2.97, 0.22, 3.19]);
      expect(await office.reverseBill(bill)).toMatchObject({ code: 'BILL_NOT_REVERSED' });
    });
  });

  it('a credit is not posted when the unit holds something else on the bill by now, but for the price only it is', async () => {
    const order = await office.ordered({ lines: [{ item: 'SCREW', quantity: 2, unit: 'XBX', price: 40 }] });
    const bill = await office.draftSalesBill({ lines: [{ order_line: order.lines[0], quantity: 2, unit: 'XBX' }] });
    const [credit, lower] = [await office.draftCredit(bill, [{ quantity: 1 }]), await office.draftCredit(bill, [{ price: 5 }])];
    expect(await office.press('erp_sales_order', 'erp_reopen_sales_order', order.id, 'sales')).toMatchObject({ ok: true });
    await office.unitHolds('SCREW', 'XBX', 100);
    for (const values of [{ unit: 'H87' }, { unit: 'XBX', price: 40 }]) expect(await office.call('sales', 'PATCH', `/data/erp_sales_order_line/${order.lines[0]}`, values)).toMatchObject({ ok: true });
    expect(await office.press('erp_sales_order', 'erp_confirm_sales_order', order.id, 'sales')).toMatchObject({ ok: true });
    await office.receive('MAIN', [{ item: 'SCREW', quantity: 200 }]);
    expect(await office.tried('sales', { with: 'NORTH', lines: [{ for: order.lines[0], quantity: 2, unit: 'XBX' }] })).toMatchObject({ ok: true });
    // The line of the bill is saved again, and that of the credit is not.
    const [line] = await office.billLines(bill);
    for (const quantity of [1, 2]) expect(await office.editBillLine(line.id, { quantity })).toMatchObject({ ok: true });
    await office.posted(bill);

    await refused(credit, `Line 1: the unit of SCREW holds 200 on this line and 100 on ${await numberOf(bill)}. Delete the line and enter it again.`);
    expect(await office.progress(order.lines[0])).toEqual({ billed: 200, to_bill: 0 });
    await office.posted(lower);
  });

  it('a credit is not posted when a unit that its bill does not have holds something else by now (rule 51)', async () => {
    const order = await office.ordered({ lines: [{ item: 'SCREW', quantity: 400, price: 0.2 }] });
    const delivery = await office.delivered(order.lines[0], 400);
    const bill = await office.billed(order);
    await office.back(delivery, 200);
    const credit = await office.draftCredit(bill, [{ quantity: 1, unit: 'XBX' }]);
    await office.unitHolds('SCREW', 'XBX', 100);
    await refused(credit, 'Line 1: the unit of SCREW held 200 when the line was saved and holds 100 now. Enter the quantity again and save the line.');
    await office.unitHolds('SCREW', 'XBX', 200);
    await office.posted(credit);
  });

  it('rule 58: a draft is in the unit of the bill where the quantity comes out exactly in it, else in the base unit', async () => {
    const drafted = async (item: string, unit: string, price: number, count: number, base: number, back: number) => {
      const order = await office.ordered({ lines: [{ item, unit, quantity: count, price }] });
      const delivery = await office.delivered(order.lines[0], base);
      await office.billed(order);
      await office.cameBack('sales', delivery, { lines: [{ of: delivery.lines[0], quantity: back }] });
      const [draft] = await office.made(office.credit(order));
      const [line] = await office.lines(draft);
      await office.posted(draft);
      return line;
    };
    // A box holds 200 screws, a gallon 3.78541 litres. Two gallons are 7.571 litres in the decimals of oil: no whole number of gallons any more, but what the bill says.
    expect(await drafted('SCREW', UNITS.box, 20, 3, 600, 50)).toEqual([0.25, UNITS.box, 20, 5]);
    expect(await drafted('OIL', UNITS.usGallon, 30, 2, 7.571, 7.571)).toEqual([2, UNITS.usGallon, 30, 60]);
    expect(await drafted('OIL', UNITS.usGallon, 30, 2, 7.571, 1)).toEqual([1, UNITS.litre, 7.92517, 7.92]);
  });

  it('a bill that takes a corrected rate runs no hook for each of its lines', async () => {
    const { id: rate } = await office.exchange('EUR', 0.8, day(-9));
    const draft = await office.draftSalesBill({ currency: 'EUR', lines: [{ price: 200 }, { price: 60 }] });
    expect(await office.call('accountsManager', 'PATCH', `/data/sys_exchange_rate/${rate}`, { rate: 0.5 })).toMatchObject({ ok: true });
    const scripts = vi.spyOn(QuickJSScriptRunner.prototype, 'run');
    try {
      const ran = () => scripts.mock.calls.map(([, , { origin }]) => origin.name);
      expect(await office.editBill(draft, { note: 'Saved once more' })).toMatchObject({ ok: true });
      expect(new Set(ran())).toEqual(new Set(['erp_sales_bill_of_draft']));
      const lines = await office.billLines(draft);
      expect(lines.map((line) => Number(line.company_amount))).toEqual([400, 120]);
      // What a person writes on a line does need them.
      expect(await office.editBillLine(lines[1].id, { price: 50 })).toMatchObject({ ok: true });
      expect(ran()).toContain('erp_sales_credit_line_amounts');
    } finally {
      scripts.mockRestore();
    }
  });

  it('rule 38: a return brings back no more than its line has left on every later day', async () => {
    const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 10, price: 180 }] });
    const delivery = await office.delivered(order.lines[0], 10, { date: day(-10) });
    const first = await office.back(delivery, 6, { date: day(-8) });
    expect(await office.reverseGoods('sales', first, { delivery_date: day(-3) })).toMatchObject({ ok: true });
    await expect(office.back(delivery, 6, { date: day(-6) })).rejects.toThrow(day(-4));
    await office.back(delivery, 6, { date: day(-3) });
    expect(await office.toCredit(order.lines[0])).toBe(0);
  });

  it('rule 38: what came back and what did not after all on one later day count together, in whatever order they are read', async () => {
    // Rows are read by their ids, which are random: with twelve lines, some of them are read in an order in which more than 10 would be back for a moment.
    const lines = Array.from({ length: 12 }, () => ({ item: 'DESK', quantity: 10, price: 180 }));
    const order = await office.ordered({ lines });
    await office.receive('MAIN', [{ item: 'DESK', quantity: 120 }], { date: day(-10) });
    const delivery = await goods(office).delivered({ with: 'NORTH', date: day(-10), lines: order.lines.map((line) => ({ for: line, quantity: 10 })) });
    const back = (quantity: number, date: string) => office.cameBack('sales', delivery, { lines: delivery.lines.map((of) => ({ of, quantity })), date });
    const wrong = [await back(5, day(-3)), await back(5, day(-3))];
    for (const one of wrong) expect(await office.reverseGoods('sales', one, { delivery_date: day(-3) })).toMatchObject({ ok: true });
    await back(6, day(-3));
    await back(4, day(-6));
    expect(await office.progress(order.lines[11])).toEqual({ billed: 0, to_bill: 0 });
  });
});
