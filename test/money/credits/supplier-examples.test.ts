import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day, UNITS } from '../../fixtures/stock-company';
import { openCreditingFromSuppliers, type CreditingFromSuppliers } from './supplier-acts';

/** The examples of docs/stages/03/examples.md for a credit from a supplier that need no payment: rules 55, 57, 60 and 70 to 72. Those written for a customer whose rule is the same here are told of MILL. */
describe('Credits from suppliers', () => {
  let office: CreditingFromSuppliers;
  beforeAll(async () => {
    office = await openCreditingFromSuppliers();
  });
  afterAll(() => office?.close());
  beforeEach(() => office.empty());
  afterEach(async () => {
    await office.billsAddUp();
    await office.ordersAddUp();
  });
  const refused = async (credit: { id: string }, reason: RegExp) => {
    const answer = await office.postBill(credit);
    expect(answer).toMatchObject({ status: 409, code: 'BILL_NOT_POSTED' });
    expect(answer.message).toMatch(reason);
    expect((await office.head(credit)).status).toBe('draft');
  };
  const nothing = async (on: { id: string }) => expect(await office.credit(on)).toMatchObject({ status: 409, code: 'NOTHING_TO_CREDIT' });

  it('EX-03-43 billed more than came', async () => {
    const { bill, line } = await office.supplied(10, { came: 8 });
    expect(await office.owed()).toBe(1000);
    expect(await office.progress(line)).toEqual({ billed: 10, to_bill: 0, not_here: 2 });
    await refused(await office.draftCredit(bill, [{ quantity: 3 }]), /At most 2 can be credited/);
    const credit = await office.draftCredit(bill, [{ quantity: 2 }]);
    expect(await office.postBill(credit)).toMatchObject({ ok: true });
    expect(await office.owed()).toBe(800);
    expect(await office.progress(line)).toEqual({ billed: 8, to_bill: 0, not_here: 0 });
  });

  it('EX-03-187 a quantity without a unit, from a supplier', async () => {
    const { lines: [line] } = await office.bought({ lines: [{ item: 'GLUE', quantity: 5, unit: UNITS.pail, price: 25 }] });
    const said = async (bill: { id: string }) => (await office.billLines(bill)).map(({ quantity, unit, base_quantity, amount }) => [Number(quantity), unit, Number(base_quantity), Number(amount)]);
    const bill = await office.posted(await office.draftPurchaseBill({ lines: [{ order_line: line, quantity: 5, price: 25 }] }));
    expect(await said(bill)).toEqual([[5, UNITS.pail, 12.5, 125]]);
    const credit = await office.draftCredit(bill, [{ quantity: 2 }]);
    expect(await said(credit)).toEqual([[2, UNITS.pail, 5, 50]]);
    expect(await office.postBill(credit)).toMatchObject({ ok: true });
  });

  // What stock is worth meanwhile, in this and the next ones, is for the cards of costs.
  it('EX-03-55 sent back after the bill, and replaced', async () => {
    const order = await office.bought({ lines: [{ item: 'DESK', quantity: 10, price: 10 }] });
    const [line] = order.lines;
    const receipt = await office.came(line, 10, { date: day(-9) });
    const [draft] = await office.made(office.bill(order));
    expect(await office.editBillLine((await office.billLines(draft))[0].id, { price: 12 })).toMatchObject({ ok: true });
    await office.withPaper(draft, { bill_date: day(-7), total: 120 });
    expect(await office.postBill(draft)).toMatchObject({ status: 409, code: 'DIFFERENCE_NOT_ACCEPTED' });
    expect(await office.accept(draft)).toMatchObject({ ok: true });
    expect(await office.postBill(draft)).toMatchObject({ ok: true });
    await office.back(receipt, 3, { replacement: true, date: day(-4) });
    expect(await office.progress(line)).toEqual({ billed: 10, to_bill: 0, not_here: 3 });
    await nothing(order);
    await office.came(line, 3, { date: day(-2) });
    expect(await office.progress(line)).toEqual({ billed: 10, to_bill: 0, not_here: 0 });
    expect(await office.owed()).toBe(120);
  });

  it("EX-03-84 a supplier's credit at another rate", async () => {
    await office.exchange('EUR', 0.8, day(-9));
    const { order, bill, receipt } = await office.supplied(10, { on: day(-9), currency: 'EUR' });
    expect(Number((await office.head(bill)).company_amount)).toBe(1250);
    await office.exchange('EUR', 0.7, day(-1));
    await office.back(receipt, 5);
    const credit = await office.credited(order);
    expect(await office.sums(credit)).toEqual([500, 0, 500]);
    expect(Number((await office.head(credit)).company_amount)).toBe(714.29);
  });

  it('EX-03-96 an order that is billed ahead, until the bill is credited', async () => {
    const { order, line } = await office.supplied(10, { came: 0 });
    await nothing(order);
    await office.did('purchase', 'close', order);
    expect(await office.progress(line)).toEqual({ billed: 10, to_bill: 0, not_here: 10 });
    await office.credited(order);
    expect(await office.progress(line)).toEqual({ billed: 0, to_bill: 0, not_here: 0 });
    expect(await office.owed()).toBe(0);
  });

  it('EX-03-104 a credit that did not fit on its day', async () => {
    const { bill } = await office.supplied(10, { on: day(-9), price: 10 });
    const first = await office.draftCredit(bill, [{ price: 60 }], { bill_date: day(-8) });
    expect(await office.postBill(first)).toMatchObject({ ok: true });
    await office.reversed(first, day(-2));
    const second = await office.draftCredit(bill, [{ price: 50 }], { bill_date: day(-5) });
    await refused(second, new RegExp(`on ${day(-3)}, more would be credited`));
    expect(await office.editBill(second, { bill_date: day(-2) })).toMatchObject({ ok: true });
    expect(await office.postBill(second)).toMatchObject({ ok: true });
    expect(await office.owed()).toBe(50);
  });

  it('EX-03-105 sent back without a return', async () => {
    const movement = await office.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 20 }], { supplier: office.idOf('MILL') });
    const [draft] = await office.made(office.billGoods(movement));
    const bill = await office.posted(draft);
    await office.sentBack(5);
    expect(await office.creditBill(bill)).toMatchObject({ status: 409, code: 'NOTHING_TO_CREDIT' });
    const [credit] = await office.made(office.creditBill(bill, true));
    const [line] = await office.billLines(credit);
    expect(line).toMatchObject({ price_only: true, price: null });
    expect(await office.editBillLine(line.id, { price: 100, for_goods_sent_back: true })).toMatchObject({ ok: true });
    await office.posted(credit);
    expect((await office.billLines(credit))[0]).toMatchObject({ price_only: true, for_goods_sent_back: true });
    expect(await office.progress(movement.lines[0], 'erp_stock_movement_line')).toEqual({ billed: 10, to_bill: 0, not_here: 0 });
    expect(await office.owed()).toBe(100);
  });

  describe('EX-03-115 credited short', () => {
    const goneBack = async (quantity: number) => {
      const order = await office.bought({ lines: [{ item: 'DESK', quantity: 10, price: 100 }] });
      const [line] = order.lines;
      const receipt = await office.came(line, 10, { date: day(-10) });
      const bill = await office.billed(order, { bill_date: day(-9) });
      await office.back(receipt, quantity, { date: day(-6) });
      expect(await office.progress(line)).toEqual({ billed: 10, to_bill: 0, not_here: quantity });
      return { bill, line };
    };

    it('all of them, and the rest later', async () => {
      const { bill, line } = await goneBack(10);
      const short = await office.draftCredit(bill, [{ quantity: 10, amount: 900 }], { bill_date: day(-5) });
      expect(await office.sums(short)).toEqual([900, 0, 900]);
      expect(await office.postBill(short)).toMatchObject({ ok: true });
      expect(await office.progress(line)).toEqual({ billed: 0, to_bill: 0, not_here: 0 });
      expect(await office.owed()).toBe(100);
      await refused(await office.draftCredit(bill, [{ price: 100.01 }], { bill_date: day(-3) }), /100\.01 is too much\. 100\.00 is left/);
      expect(await office.postBill(await office.draftCredit(bill, [{ price: 100 }], { bill_date: day(-3) }))).toMatchObject({ ok: true });
      expect(await office.owed()).toBe(0);
    });

    it('six of them', async () => {
      const { bill, line } = await goneBack(6);
      expect(await office.postBill(await office.draftCredit(bill, [{ quantity: 6, amount: 500 }], { bill_date: day(-5) }))).toMatchObject({ ok: true });
      expect(await office.progress(line)).toEqual({ billed: 4, to_bill: 0, not_here: 0 });
      expect(await office.owed()).toBe(500);
    });
  });

  describe('EX-03-183 a credit for goods that were never kept', () => {
    const takenBack = async () => {
      const movement = await office.receive('MAIN', [{ item: 'DESK', quantity: 5, unit_cost: 100 }], { supplier: office.idOf('MILL') });
      const [draft] = await office.made(office.billGoods(movement));
      const bill = await office.posted(draft);
      await office.posted(await office.draftCredit(bill, [{ price: 40 }]));
      expect(await office.press('erp_stock_movement', 'erp_reverse_movement', movement.id, 'manager')).toMatchObject({ ok: true });
      const progress = () => office.progress(movement.lines[0], 'erp_stock_movement_line');
      expect(await progress()).toEqual({ billed: 5, to_bill: 0, not_here: 5 });
      return { bill, progress };
    };

    it('two of them', async () => {
      const { bill, progress } = await takenBack();
      const credit = await office.draftCredit(bill, [{ quantity: 2 }]);
      expect(await office.sums(credit)).toEqual([184, 0, 184]);
      await office.posted(credit);
      expect((await progress()).billed).toBe(3);
      expect(await office.owed()).toBe(276);
    });

    it('with Credit on the bill', async () => {
      const { bill } = await takenBack();
      const [credit] = await office.made(office.creditBill(bill));
      expect((await office.billLines(credit)).map(({ quantity, amount }) => [Number(quantity), Number(amount)])).toEqual([[5, 460]]);
    });
  });

  describe('EX-03-133 a bill with tax is credited piece by piece', () => {
    it('one a day', async () => {
      const { order, line, receipt } = await office.supplied(3, { price: 0.99, tax: await office.rate(7.25) });
      const credits: number[][] = [];
      for (let i = 0; i < 3; i++) {
        await office.back(receipt, 1);
        credits.push(await office.sums(await office.credited(order)));
      }
      expect(credits).toEqual([[0.99, 0.07, 1.06], [0.99, 0.08, 1.07], [0.99, 0.07, 1.06]]);
      expect((await office.progress(line)).billed).toBe(0);
      expect(await office.owed()).toBe(0);
    });

    it('after a price only', async () => {
      const { order, bill, receipt } = await office.supplied(10, { price: 180, tax: await office.rate(20) });
      const first = await office.draftCredit(bill, [{ price: 50 }]);
      expect(await office.sums(first)).toEqual([50, 10, 60]);
      expect(await office.postBill(first)).toMatchObject({ ok: true });
      await office.back(receipt, 10);
      expect(await office.sums(await office.credited(order))).toEqual([1750, 350, 2100]);
      expect(await office.owed()).toBe(0);
    });
  });

  it('EX-03-138 one credit for two bills', async () => {
    const tax = await office.rate(20);
    const [a, b] = [await office.supplied(10, { tax }), await office.supplied(5, { tax })];
    await office.back(a.receipt, 2);
    await office.back(b.receipt, 1);
    expect(await office.sums(await office.credited([a.order, b.order]))).toEqual([300, 60, 360]);
    expect((await office.openItems()).map((item) => Number(item.open_amount))).toEqual([960, 480, 0]);
  });

  it('EX-03-139 goods that cost nothing come back', async () => {
    const { order, line, receipt, bill } = await office.supplied(10, { price: 180, discount: 100 });
    await office.back(receipt, 2);
    const credit = await office.credited(order);
    expect(await office.sums(credit)).toEqual([0, 0, 0]);
    expect(await office.progress(line)).toEqual({ billed: 8, to_bill: 0, not_here: 0 });
    expect(await office.openItems()).toEqual([]);
    await refused(await office.draftCredit(bill, [{ price: 0 }]), /comes to nothing/);

    const other = await office.supplied(10, { price: 180 });
    expect(await office.postBill(await office.draftCredit(other.bill, [{ price: 1800 }]))).toMatchObject({ ok: true });
    await office.back(other.receipt, 2);
    expect(await office.sums(await office.credited(other.order))).toEqual([0, 0, 0]);
    expect((await office.progress(other.line)).billed).toBe(8);
  });

  it('EX-03-142 billed, and still on its way', async () => {
    const { order } = await office.supplied(10, { came: 8 });
    await nothing(order);
    await office.did('purchase', 'close', order);
    const [draft] = await office.made(office.credit(order));
    expect(await office.lines(draft)).toEqual([[2, 'H87', 100, 200]]);
    await nothing(order);

    const other = await office.supplied();
    await office.back(other.receipt, 3, { replacement: true });
    await nothing(other.order);
  });

  it('EX-03-143 settled outside of a supplier, and then sent back', async () => {
    const order = await office.bought({ lines: [{ item: 'DESK', quantity: 10, price: 180, tax: await office.rate(20) }] });
    const [line] = order.lines;
    const receipt = await office.came(line, 10);
    const [outside] = await office.made(office.settle([line]));
    expect(await office.postBill(outside, 'accountsManager')).toMatchObject({ ok: true });
    expect(await office.sums(outside)).toEqual([1800, 360, 2160]);
    expect(await office.owed()).toBe(0);
    await office.back(receipt, 2);
    expect(await office.sums(await office.credited(order))).toEqual([360, 72, 432]);
    expect((await office.progress(line)).billed).toBe(8);
    expect(await office.owed()).toBe(-432);
  });

  it('EX-03-155 credited for goods', async () => {
    const { order, receipt, bill } = await office.supplied();
    await office.back(receipt, 1);
    await office.credited(order);
    await office.sentBack(1);
    for (const line of [{ price: 100, for_goods_sent_back: true }, { price: 50 }]) expect(await office.postBill(await office.draftCredit(bill, [line]))).toMatchObject({ ok: true });
    const freight = await office.draftPurchaseBill({ kind: 'credit', lines: [{ category: office.idOf('Freight'), quantity: 1, price: 30 }] });
    await office.posted(freight);
    expect(await office.owed()).toBe(720);
    // The report adds these up: with a quantity, or marked.
    const lines = (await office.rows('erp_purchase_bill_line')).filter(({ purchase_bill }) => purchase_bill !== bill.id);
    const sum = (some: typeof lines) => some.reduce((all, { amount }) => all + Number(amount), 0);
    expect(sum(lines)).toBe(280);
    expect(sum(lines.filter(({ credited_line, price_only, for_goods_sent_back }) => credited_line && (!price_only || for_goods_sent_back)))).toBe(200);
  });
});
