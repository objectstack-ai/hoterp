import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../../fixtures/stock-company';
import { openBilling, type Billing } from './acts';

/** The examples of docs/stages/03/examples.md that need a bill to a customer and no payment: rules 51 to 56, 59 and 60. */
describe('Bills to customers', () => {
  let office: Billing;
  beforeAll(async () => {
    office = await openBilling();
  });
  afterAll(() => office?.close());
  beforeEach(() => office.empty());
  afterEach(async () => {
    await office.billsAddUp();
    await office.ordersAddUp();
  });
  const desks = (quantity: number, price = 180, others: Record<string, unknown> = {}) => office.ordered({ lines: [{ item: 'DESK', quantity, price }], ...others });

  it('EX-03-01 one bill for two deliveries', async () => {
    const order = await desks(10);
    await office.delivered(order.lines[0], 4);
    await office.delivered(order.lines[0], 6);
    const bill = await office.billed(order);
    expect(await office.lines(bill)).toEqual([[10, 'H87', 180, 1800]]);
    expect(await office.progress(order.lines[0])).toEqual({ billed: 10, to_bill: 0 });
    expect(await office.owes()).toBe(1800);
  });

  it('EX-03-02 billed in parts', async () => {
    const order = await desks(10);
    await office.delivered(order.lines[0], 4);
    const first = await office.billed(order);
    await office.delivered(order.lines[0], 6);
    const second = await office.billed(order);
    expect([await office.sums(first), await office.sums(second)]).toEqual([[720, 0, 720], [1080, 0, 1080]]);
    expect((await office.openItems()).map((item) => Number(item.open_amount))).toEqual([720, 1080]);
    expect(await office.owes()).toBe(1800);
  });

  it('EX-03-03 one bill for two orders', async () => {
    const [a, b] = [await desks(4), await desks(5, 175)];
    await office.delivered(a.lines[0], 4);
    await office.delivered(b.lines[0], 3);
    const drafts = await office.made(office.bill([a, b]));
    expect(drafts).toHaveLength(1);
    expect(await office.lines(drafts[0])).toEqual([[4, 'H87', 180, 720], [3, 'H87', 175, 525]]);
    expect(await office.sums(drafts[0])).toEqual([1245, 0, 1245]);
  });

  it('EX-03-04 not before it is delivered', async () => {
    const order = await desks(10);
    await office.delivered(order.lines[0], 6);
    const [draft] = await office.made(office.bill(order));
    const [line] = await office.billLines(draft);
    expect(Number(line.quantity)).toBe(6);
    expect(await office.editBillLine(line.id, { quantity: 7 })).toMatchObject({ ok: true });
    const answer = await office.postBill(draft);
    expect(answer).toMatchObject({ status: 409, code: 'BILL_NOT_POSTED' });
    expect(answer.message).toMatch(/\b7\b.*\b6\b/);
    expect(await office.progress(order.lines[0])).toEqual({ billed: 0, to_bill: 6 });
    expect(await office.openItems()).toEqual([]);
  });

  it('EX-03-05 pressed twice', async () => {
    const order = await desks(10);
    await office.delivered(order.lines[0], 6);
    const [draft] = await office.made(office.bill(order));
    const { bill_number } = await office.head(draft);
    const again = await office.bill(order);
    expect(again).toMatchObject({ status: 409, code: 'NOTHING_TO_BILL' });
    expect(again.message).toContain(bill_number);
    // The two who press at the same moment have a draft of 6 each.
    const copy = await office.draftSalesBill({ lines: [{ order_line: order.lines[0], quantity: 6 }] });
    await office.posted(draft);
    expect(await office.postBill(copy)).toMatchObject({ status: 409, code: 'BILL_NOT_POSTED' });
    expect(await office.progress(order.lines[0])).toEqual({ billed: 6, to_bill: 0 });
  });

  it('EX-03-06 ten bills of the same goods, one after the other', async () => {
    const order = await desks(10);
    await office.delivered(order.lines[0], 10);
    const answers: boolean[] = [];
    for (let i = 0; i < 10; i++) answers.push((await office.postBill(await office.draftSalesBill({ lines: [{ order_line: order.lines[0], quantity: 3 }] }))).ok);
    expect(answers.filter(Boolean)).toHaveLength(3);
    expect(await office.progress(order.lines[0])).toEqual({ billed: 9, to_bill: 1 });
  });

  it('EX-03-07 tax by rate', async () => {
    const [low, high] = [await office.rate(7.25), await office.rate(20)];
    const bill = await office.draftSalesBill({ lines: [...[0.99, 0.99, 0.99].map((price) => ({ quantity: 1, price, tax: low })), { quantity: 1, price: 10, tax: high }] });
    const taxes = async () => (await office.rows('erp_sales_bill_tax', { sales_bill: bill.id }))
      .map(({ percentage, taxed_amount, tax }) => [percentage, taxed_amount, tax].map(Number)).sort((a, b) => a[0] - b[0]);
    for (const step of ['draft', 'posted']) {
      if (step === 'posted') await office.posted(bill);
      expect(await office.sums(bill)).toEqual([12.97, 2.22, 15.19]);
      expect(await taxes()).toEqual([[7.25, 2.97, 0.22], [20, 10, 2]]);
    }
  });

  it('EX-03-08 a discount', async () => {
    const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 3, price: 33.335, discount: 10, tax: await office.rate(20) }] });
    await office.delivered(order.lines[0], 3);
    expect(await office.sums(await office.billed(order))).toEqual([90, 18, 108]);
  });

  it('EX-03-09 yen', async () => {
    await office.exchange('JPY', 150, day(-1));
    const bill = await office.draftSalesBill({ with: 'SOUTH', currency: 'JPY', lines: [{ quantity: 3, price: 333.5, tax: await office.rate(10) }] });
    await office.posted(bill);
    expect(await office.amounts('erp_sales_bill', bill.id)).toEqual({ net: 1001, tax: 100, total: 1101, company_amount: 7.34 });
  });

  it('EX-03-10 the rate of the day', async () => {
    await office.exchange('EUR', 0.8, day(-10));
    await office.exchange('EUR', 0.9, day());
    const euros = async (bill_date: string) => {
      const bill = await office.draftSalesBill({ currency: 'EUR', bill_date, lines: [{ quantity: 1, price: 100 }] });
      await office.posted(bill);
      return (await office.amounts('erp_sales_bill', bill.id)).company_amount;
    };
    expect(await euros(day(-1))).toBe(125);
    expect(await euros(day())).toBe(111.11);
    const answer = await office.call('accounts', 'POST', '/data/erp_sales_bill', { customer: office.idOf('NORTH'), currency: 'EUR', bill_date: day(-11) });
    expect(answer).toMatchObject({ ok: false, message: `There is no exchange rate for EUR on ${day(-11)}. Ask the accounts manager to enter one.` });
  });

  it('EX-03-11 due dates', async () => {
    const [days, end] = [await office.terms('30 days', 30), await office.terms('10 days from the end of the month', 10, true)];
    const due = async (terms: string, bill_date: string) => {
      const bill = await office.draftSalesBill({ payment_terms: office.idOf(terms), bill_date, lines: [{ quantity: 1, price: 1 }] });
      await office.posted(bill);
      const [item] = await office.rows('erp_receivable', { source_record: bill.id });
      return [(await office.head(bill)).due_date, item.due_date].map((date) => String(date).slice(0, 10));
    };
    expect(await due(days, '2026-01-31')).toEqual(['2026-03-02', '2026-03-02']);
    expect(await due(days, '2026-01-15')).toEqual(['2026-02-14', '2026-02-14']);
    expect(await due(end, '2026-01-31')).toEqual(['2026-02-10', '2026-02-10']);
    expect(await due(end, '2026-01-15')).toEqual(['2026-02-10', '2026-02-10']);
  });

  it('EX-03-12 goods sold without an order', async () => {
    await office.create('masterData', 'erp_sales_price', { item: office.idOf('DESK'), currency: 'USD', unit: 'H87', price: 190 });
    await office.desks(2);
    const movement = await office.issue('MAIN', [{ item: 'DESK', quantity: 2 }], { customer: office.idOf('NORTH') });
    const [draft] = await office.made(office.billGoods(movement));
    expect(await office.addBillLine(draft, { category: office.idOf('Freight'), description: 'Delivery', quantity: 1, price: 45 })).toMatchObject({ ok: true });
    await office.posted(draft);
    expect(await office.lines(draft)).toEqual([[2, 'H87', 190, 380], [1, null, 45, 45]]);
    expect(await office.owes()).toBe(425);
    const reverse = () => office.press('erp_stock_movement', 'erp_reverse_movement', movement.id, 'manager');
    expect(await reverse()).toMatchObject({ ok: false });
    await office.reversed(draft);
    expect(await reverse()).toMatchObject({ ok: true });
    expect(await office.owes()).toBe(0);
  });

  it('EX-03-13 part of a gallon order', async () => {
    const order = await office.ordered({ lines: [{ item: 'OIL', quantity: 2, unit: 'GLL', price: 30 }] });
    await office.delivered(order.lines[0], 3.785);
    const [draft] = await office.made(office.bill(order));
    expect(await office.lines(draft)).toEqual([[3.785, 'LTR', 7.92517, 30]]);
    await office.posted(draft);
  });

  it('EX-03-14 goods and a service', async () => {
    const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 2, price: 180 }, { item: 'ASSEMBLY', quantity: 3.5, price: 40 }] });
    await office.delivered(order.lines[0], 2);
    await office.delivered(order.lines[1], 3.5);
    const bill = await office.billed(order);
    expect((await office.lines(bill)).map(([, , , amount]) => amount)).toEqual([360, 140]);
    expect(await office.sums(bill)).toEqual([500, 0, 500]);
  });

  it('EX-03-15 settled outside', async () => {
    const order = await desks(10);
    await office.delivered(order.lines[0], 10);
    const [draft] = await office.made(office.settle(order.lines));
    expect(await office.head(draft)).toMatchObject({ kind: 'settled_outside', note: 'Billed in the old system.' });
    expect(await office.postBill(draft)).toMatchObject({ status: 403, code: 'MONEY_FOR_MANAGER' });
    await office.posted(draft, 'accountsManager');
    expect(await office.progress(order.lines[0])).toEqual({ billed: 10, to_bill: 0 });
    expect(await office.openItems()).toEqual([]);
  });

  it('EX-03-16 opening balances', async () => {
    const drafts: string[] = [];
    for (const [opening_amount, due_date] of [[700, day(-40)], [250, day(5)], [-100]] as const)
      drafts.push((await office.draftSalesBill({ kind: 'opening', opening_amount, ...(due_date ? { due_date } : {}) }, 'accountsManager')).id);
    const answer = await office.pressTicked('erp_sales_bill', 'erp_post_sales_bill', drafts, 'accountsManager');
    expect(answer).toMatchObject({ ok: true, data: { succeeded: drafts, failed: [] } });
    expect(await office.owes()).toBe(850);
    expect((await office.openItems()).map(({ due_date }) => due_date && String(due_date).slice(0, 10))).toEqual([day(-40), day(5), null]);
  });

  it('EX-03-100 a bill dated before the delivery', async () => {
    const order = await desks(10, 180, { order_date: day(-5) });
    await office.delivered(order.lines[0], 10, { date: day(-2) });
    const [draft] = await office.made(office.bill(order));
    expect(await office.editBill(draft, { bill_date: day(-3) })).toMatchObject({ ok: true });
    expect(await office.postBill(draft)).toMatchObject({ status: 409, code: 'BILL_NOT_POSTED' });
    expect(await office.editBill(draft, { bill_date: day(-2) })).toMatchObject({ ok: true });
    await office.posted(draft);
  });

  describe('EX-03-109 an order from before the tax', () => {
    /** As the upgrade finds it: Confirm did not know of tax yet, and NORTH has a rate since. */
    const before = async () => {
      const order = await desks(10);
      await office.write('erp_sales_order', { id: order.id, tax: null, total_with_tax: null, taxed_by_rate: null });
      await office.delivered(order.lines[0], 4);
      await office.write('erp_customer', { id: office.idOf('NORTH'), tax_rate: office.idOf(await office.rate(20)) });
      return order;
    };
    const confirmedAgain = async (order: { id: string; lines: string[] }) => {
      await office.did('sales', 'reopen', order);
      await office.did('sales', 'confirm', order);
      expect(Number((await office.rows('erp_sales_order', { id: order.id }))[0].total_with_tax)).toBe(2160);
      expect((await office.rows('erp_sales_order_line', { id: order.lines[0] }))[0].tax_rate).toBe(office.idOf('20 percent'));
    };

    it('is confirmed again before it is billed', async () => {
      const order = await before();
      const answer = await office.bill(order);
      expect(answer).toMatchObject({ status: 409, code: 'NOTHING_TO_BILL' });
      expect(answer.message).toContain(order.number);
      expect(await office.rows('erp_sales_bill')).toEqual([]);
      await confirmedAgain(order);
      expect(await office.sums(await office.billed(order))).toEqual([720, 144, 864]);
    });

    it('case 2: what was billed in the old system is settled outside first', async () => {
      const order = await before();
      await office.posted((await office.made(office.settle(order.lines)))[0], 'accountsManager');
      expect(await office.progress(order.lines[0])).toEqual({ billed: 4, to_bill: 0 });
      await confirmedAgain(order);
      await office.delivered(order.lines[0], 6);
      expect(await office.sums(await office.billed(order))).toEqual([1080, 216, 1296]);
    });
  });

  it('EX-03-111 sold without a name', async () => {
    await office.desks(10);
    const movement = await office.issue('MAIN', [{ item: 'DESK', quantity: 3 }]);
    expect(await office.progress(movement.lines[0], 'erp_stock_movement_line')).toEqual({ billed: 0, to_bill: 0 });
    expect(await office.billGoods(movement)).toMatchObject({ status: 409, code: 'NOTHING_TO_BILL' });
  });

  it('EX-03-114 the price changes when a part is billed', async () => {
    const order = await desks(12, 150);
    const [line] = order.lines;
    await office.delivered(line, 5);
    const first = await office.billed(order);
    await office.delivered(line, 2);
    const [draft] = await office.made(office.bill(order));
    await office.did('sales', 'reopen', order);
    await office.editOrderLine('sales', line, { price: 135 });
    await office.did('sales', 'confirm', order);

    expect(await office.sums(first)).toEqual([750, 0, 750]);
    const refused = await office.postBill(draft);
    expect(refused).toMatchObject({ status: 409, code: 'BILL_NOT_POSTED' });
    expect(refused.message).toMatch(/[Ll]ine 1\b/);
    const [old] = await office.billLines(draft);
    expect(await office.call('accounts', 'DELETE', `/data/erp_sales_bill_line/${old.id}`)).toMatchObject({ ok: true });
    expect(await office.sums(await office.billed(order))).toEqual([270, 0, 270]);
    await office.delivered(line, 5);
    expect(await office.sums(await office.billed(order))).toEqual([675, 0, 675]);
    expect(await office.owes()).toBe(1695);
    expect(Number((await office.rows('erp_sales_order', { id: order.id }))[0].total)).toBe(1620);
  });

  describe('EX-03-136 the older delivery is billed last', () => {
    const bills = async (line: string, quantity: number, bill_date: string) => office.draftSalesBill({ bill_date, lines: [{ order_line: line, quantity }] });

    it('is posted, as it is in the other order', async () => {
      const { lines: [line] } = await desks(10, 180, { order_date: day(-12) });
      await office.delivered(line, 4, { date: day(-10) });
      await office.delivered(line, 6);
      await office.posted(await bills(line, 6, day()));
      await office.posted(await bills(line, 4, day(-10)));
      expect(await office.progress(line)).toEqual({ billed: 10, to_bill: 0 });
    });

    it('is refused for a day on which a later bill would have more than had been delivered', async () => {
      const { lines: [line] } = await desks(10, 180, { order_date: day(-12) });
      await office.delivered(line, 4, { date: day(-10) });
      await office.delivered(line, 3, { date: day(-6) });
      await office.delivered(line, 3);
      await office.posted(await bills(line, 7, day(-6)));
      const last = await bills(line, 3, day(-10));
      const answer = await office.postBill(last);
      expect(answer).toMatchObject({ status: 409, code: 'BILL_NOT_POSTED' });
      expect(answer.message).toContain(`Line 1: on ${day(-6)}, more DESK would be billed than had been delivered. Use a later bill date.`);
      expect(await office.progress(line)).toEqual({ billed: 7, to_bill: 3 });
      expect(await office.editBill(last, { bill_date: day() })).toMatchObject({ ok: true });
      await office.posted(last);
      expect(await office.progress(line)).toEqual({ billed: 10, to_bill: 0 });
    });
  });

  it('EX-03-137 lines that cancel out', async () => {
    const tax = await office.rate(20);
    const one = async (price: number) => {
      const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 1, price, tax }] });
      await office.delivered(order.lines[0], 1);
      return order;
    };
    const off = { category: office.idOf('Freight'), quantity: -1, price: 100, tax_rate: office.idOf(tax) };
    const [draft] = await office.made(office.bill([await one(50), await one(100)]));
    expect(await office.addBillLine(draft, off)).toMatchObject({ ok: true });
    await office.posted(draft);
    expect(await office.sums(draft)).toEqual([50, 10, 60]);

    const [nothing] = await office.made(office.bill(await one(100)));
    expect(await office.addBillLine(nothing, off)).toMatchObject({ ok: true });
    await office.posted(nothing);
    expect(await office.sums(nothing)).toEqual([0, 0, 0]);
    expect(await office.openItems()).toHaveLength(1);
  });

  it('EX-03-143 settled outside, with tax', async () => {
    const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 10, price: 180, tax: await office.rate(20) }] });
    await office.delivered(order.lines[0], 10);
    const [draft] = await office.made(office.settle(order.lines));
    await office.posted(draft, 'accountsManager');
    expect(await office.sums(draft)).toEqual([1800, 360, 2160]);
    expect(await office.owes()).toBe(0);
  });

  it('EX-03-145 another customer on the draft', async () => {
    const [twenty, low] = [await office.rate(20), await office.rate(7.25)];
    await office.write('erp_customer', { id: office.idOf('NORTH'), tax_rate: office.idOf(twenty) });
    await office.write('erp_item', { id: office.idOf('DESK'), tax_rate: office.idOf(low) });
    await office.desks(10);
    const movement = await office.issue('MAIN', [{ item: 'DESK', quantity: 10 }], { customer: office.idOf('NORTH') });
    const draft = await office.draftSalesBill({ lines: [{ movement_line: movement.lines[0], quantity: 10, price: 180 }] });
    expect(await office.sums(draft)).toEqual([1800, 360, 2160]);
    expect(await office.editBill(draft, { customer: office.idOf('SOUTH') })).toMatchObject({ ok: true });
    expect(await office.sums(draft)).toEqual([1800, 130.5, 1930.5]);
    expect(await office.editBillLine(draft.lines[0], { tax_rate: null })).toMatchObject({ ok: true });
    expect(await office.sums(draft)).toEqual([1800, 0, 1800]);
  });

  it('EX-03-146 a percentage is changed when the only bill with the rate was reversed', async () => {
    const rate = await office.rate(20);
    const bill = await office.draftSalesBill({ lines: [{ quantity: 1, price: 100, tax: rate }] });
    await office.posted(bill);
    await office.reversed(bill);
    expect(await office.call('accountsManager', 'PATCH', `/data/erp_tax_rate/${office.idOf(rate)}`, { percentage: 19 })).toMatchObject({ ok: false });
  });

  it('EX-03-152 billed in yen', async () => {
    await office.exchange('JPY', 150, day(-1));
    const bill = await office.draftSalesBill({ currency: 'JPY', lines: [1, 2, 3].map(() => ({ quantity: 1, price: 100 })) });
    await office.posted(bill);
    expect((await office.amounts('erp_sales_bill', bill.id)).company_amount).toBe(2);
    expect((await office.billLines(bill)).map((line) => Number(line.company_amount))).toEqual([0.67, 0.67, 0.67]);
  });

  describe('Reverse', () => {
    it('EX-03-21 of a bill that nothing paid: nothing is billed, and nothing is open on either', async () => {
      const order = await desks(10);
      await office.delivered(order.lines[0], 10);
      const bill = await office.billed(order);
      const reversal = await office.reversed(bill);
      expect(await office.progress(order.lines[0])).toEqual({ billed: 0, to_bill: 10 });
      expect((await office.openItems()).map((item) => [Number(item.amount), Number(item.open_amount)])).toEqual([[1800, 0], [-1800, 0]]);
      expect(await office.head(bill)).toMatchObject({ status: 'reversed' });
      expect(await office.sums(reversal)).toEqual([-1800, 0, -1800]);
      // And it can be billed again.
      expect(await office.sums(await office.billed(order))).toEqual([1800, 0, 1800]);
    });
  });
});
