import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day, UNITS } from '../../fixtures/stock-company';
import { confirming } from '../../orders/confirming/acts';
import { openBillingFromSuppliers, type BillingFromSuppliers } from './supplier-acts';

/** The examples of docs/stages/03/examples.md for a bill from a supplier that need no payment: rules 59, 60, 69 to 71, and 52 for goods that came without an order. */
describe('Bills from suppliers', () => {
  let office: BillingFromSuppliers;
  beforeAll(async () => {
    office = await openBillingFromSuppliers();
  });
  afterAll(() => office?.close());
  beforeEach(() => office.empty());
  afterEach(async () => {
    await office.billsAddUp();
    await office.ordersAddUp();
  });

  /** An order to MILL at 100.00 a desk of which so many came, all of them unless the example says otherwise. */
  const desks = async (quantity: number, { came = quantity, price = 100, ...line }: { came?: number; price?: number | null; tax?: string } = {}) => {
    const order = await office.bought({ lines: [{ item: 'DESK', quantity, price, ...line }] });
    if (came) await office.came(order.lines[0], came);
    return { ...order, line: order.lines[0] };
  };
  const draftOf = async (order: { id: string }) => (await office.made(office.bill(order)))[0];
  const NEEDS_ACCEPTANCE = { status: 409, code: 'DIFFERENCE_NOT_ACCEPTED' };
  const NOT_POSTED = { status: 409, code: 'BILL_NOT_POSTED' };

  it('EX-03-40 it agrees', async () => {
    const order = await desks(10, { tax: await office.rate(20) });
    const draft = await draftOf(order);
    expect(await office.lines(draft)).toEqual([[10, 'H87', 100, 1000]]);
    await office.posted(draft, { number: 'INV-7', total: 1200 });
    expect(await office.sums(draft)).toEqual([1000, 200, 1200]);
    expect(await office.owed()).toBe(1200);
    expect(await office.progress(order.line)).toEqual({ billed: 10, to_bill: 0, not_here: 0 });
  });

  describe('EX-03-41 a cent of tax', () => {
    it('is typed over', async () => {
      const draft = await draftOf(await desks(10, { tax: await office.rate(20) }));
      await office.withPaper(draft, { number: 'INV-7', total: 1200.01 });
      const answer = await office.postBill(draft);
      expect(answer).toMatchObject(NOT_POSTED);
      expect(answer.message).toMatch(/1,?200\.01.*1,?200\.00/);
      expect(await office.typeTax(draft, 200.01)).toMatchObject({ ok: true });
      expect(await office.postBill(draft)).toMatchObject({ ok: true });
      expect(await office.owed()).toBe(1200.01);
    });

    it.each([[0.27, true], [0.28, false]])('of 0.22, typed as %d', async (typed, enough) => {
      const tax = await office.rate(7.25);
      const draft = await office.draftPurchaseBill({ lines: [{ quantity: 3, price: 0.99, tax }] });
      expect(await office.sums(draft)).toEqual([2.97, 0.22, 3.19]);
      expect(await office.typeTax(draft, typed)).toMatchObject({ ok: true });
      await office.withPaper(draft);
      expect(await office.postBill(draft)).toMatchObject(enough ? { ok: true } : NEEDS_ACCEPTANCE);
      if (enough) return;
      expect(await office.accept(draft)).toMatchObject({ ok: true });
      expect(await office.postBill(draft)).toMatchObject({ ok: true });
      expect(await office.owed()).toBe(3.25);
    });
  });

  it('EX-03-42 the same bill twice', async () => {
    const bill = (supplier: string) => office.draftPurchaseBill({ with: supplier, lines: [{ quantity: 1, price: 100 }] });
    const first = await office.posted(await bill('MILL'), { number: 'INV-7' });
    const second = await office.withPaper(await bill('MILL'), { number: ' inv-7' });
    expect((await office.head(second)).supplier_bill_number).toBe('INV-7');
    const answer = await office.postBill(second);
    expect(answer).toMatchObject(NOT_POSTED);
    expect(answer.message).toContain('INV-7');
    expect(answer.message).toContain((await office.head(first)).bill_number);
    await office.posted(await bill('PAINTCO'), { number: 'INV-7' });
    // The number of a bill that was reversed is free again.
    await office.reversed(first);
    expect(await office.postBill(second)).toMatchObject({ ok: true });
  });

  it('EX-03-43 billed more than came', async () => {
    const order = await desks(10, { came: 8 });
    const draft = await draftOf(order);
    expect(await office.lines(draft)).toEqual([[8, 'H87', 100, 800]]);
    const [line] = await office.billLines(draft);
    expect(await office.editBillLine(line.id, { quantity: 10 })).toMatchObject({ ok: true });
    await office.posted(draft);
    expect(await office.owed()).toBe(1000);
    expect(await office.progress(order.line)).toEqual({ billed: 10, to_bill: 0, not_here: 2 });
  });

  describe('EX-03-44 more or dearer than ordered', () => {
    const bill = async (values: Record<string, unknown>) => {
      const draft = await draftOf(await desks(10));
      const [{ id }] = await office.billLines(draft);
      expect(await office.editBillLine(id, values)).toMatchObject({ ok: true });
      return { ...(await office.withPaper(draft)), line: id };
    };

    it('more needs somebody', async () => {
      const answer = await office.postBill(await bill({ quantity: 11 }));
      expect(answer).toMatchObject(NEEDS_ACCEPTANCE);
      expect(answer.message).toMatch(/\b11 DESK\b.*\b10\b/);
    });

    it('dearer needs somebody, and again after a change', async () => {
      const draft = await bill({ price: 102 });
      const answer = await office.postBill(draft);
      expect(answer).toMatchObject(NEEDS_ACCEPTANCE);
      expect(answer.message).toMatch(/102.*100/);
      expect(await office.accept(draft)).toMatchObject({ ok: true });
      expect(await office.head(draft)).toMatchObject({ difference_accepted_by: expect.any(String), difference_accepted_at: expect.anything() });
      expect(await office.editBillLine(draft.line, { price: 101 })).toMatchObject({ ok: true });
      expect((await office.head(draft)).difference_accepted_by ?? null).toBeNull();
      await office.withPaper(draft);
      expect(await office.postBill(draft)).toMatchObject(NEEDS_ACCEPTANCE);
      expect(await office.accept(draft)).toMatchObject({ ok: true });
      expect(await office.postBill(draft)).toMatchObject({ ok: true });
      expect(await office.owed()).toBe(1010);
    });

    it('cheaper needs nobody', async () => {
      expect(await office.postBill(await bill({ price: 98 }))).toMatchObject({ ok: true });
      expect(await office.owed()).toBe(980);
    });
  });

  describe('EX-03-176 a bill for one of two receipts', () => {
    const twice = async () => {
      const order = await desks(10, { came: 0 });
      return { order, receipts: [await office.came(order.line, 4), await office.came(order.line, 6)] };
    };

    it('the first receipt, then the order', async () => {
      const { order, receipts } = await twice();
      const [first] = await office.made(office.billReceipts([receipts[0]]));
      expect(await office.lines(first)).toEqual([[4, 'H87', 100, 400]]);
      expect(await office.lines(await draftOf(order))).toEqual([[6, 'H87', 100, 600]]);
    });

    it('both receipts', async () => {
      const { receipts } = await twice();
      const drafts = await office.made(office.billReceipts(receipts));
      expect(drafts).toHaveLength(1);
      expect(await office.sums(drafts[0])).toEqual([1000, 0, 1000]);
    });

    it('goods without an order and without a cost', async () => {
      const movement = await office.receive('MAIN', [{ item: 'DESK', quantity: 5 }], { supplier: office.idOf('MILL') });
      const [draft] = await office.made(office.billGoods(movement));
      const [line] = await office.billLines(draft);
      expect([Number(line.quantity), line.price]).toEqual([5, null]);
      expect(await office.editBillLine(line.id, { price: 95 })).toMatchObject({ ok: true });
      await office.withPaper(draft);
      expect(await office.postBill(draft)).toMatchObject(NEEDS_ACCEPTANCE);
      expect(await office.accept(draft)).toMatchObject({ ok: true });
      expect(await office.postBill(draft)).toMatchObject({ ok: true });
      expect(await office.owed()).toBe(475);
    });
  });

  it('EX-03-177 billed, not here, when paying', async () => {
    const order = await desks(10, { came: 0 });
    const bills = [];
    for (const quantity of [4, 6]) bills.push(await office.posted(await office.draftPurchaseBill({ lines: [{ order_line: order.line, quantity }] })));
    await office.came(order.line, 5);
    expect(await office.progress(order.line)).toEqual({ billed: 10, to_bill: 0, not_here: 5 });
    const answer = await office.pay((await office.openItems()).map(({ id }) => id));
    expect(answer).toMatchObject({ ok: true, data: { drafts: [{ amount: '1000.00' }], not_here: `${(await office.head(bills[1])).bill_number}: 5 DESK` } });
  });

  it('EX-03-179 one too many was accepted, and it is eleven now', async () => {
    const order = await desks(10);
    const a = await office.withPaper(await office.draftPurchaseBill({ lines: [{ order_line: order.line, quantity: 11 }] }));
    expect(await office.accept(a)).toMatchObject({ ok: true });
    await office.posted(await office.draftPurchaseBill({ lines: [{ order_line: order.line, quantity: 10 }] }));
    expect(await office.postBill(a)).toMatchObject({ ...NEEDS_ACCEPTANCE, message: expect.stringMatching(/21 DESK would be billed, and at most 10/) });
    expect(await office.owed()).toBe(1000);
  });

  it('EX-03-181 half a desk on a bill', async () => {
    const order = await office.bought({ lines: [{ item: 'DESK', quantity: 10, price: 100 }, { item: 'OIL', quantity: 20, price: 2 }] });
    const draft = await office.draftPurchaseBill({ lines: [] });
    const add = (line: string, quantity: number, unit: string) => office.addBillLine(draft, { order_line: line, quantity, unit, price: 1 });
    expect(await add(order.lines[0], 2.5, UNITS.piece)).toMatchObject({ status: 400, message: 'Line 1: DESK is kept in whole numbers, so 2.5 is not possible.' });
    expect(await add(order.lines[1], 2, UNITS.usGallon)).toMatchObject({ ok: true });
    expect(await add(order.lines[1], 1.2345, UNITS.litre)).toMatchObject({ status: 400, message: expect.stringContaining('has more decimals than the 3') });
    expect((await office.billLines(draft)).map(({ base_quantity }) => Number(base_quantity))).toEqual([7.571]);
  });

  it('EX-03-179 accepted, and overtaken', async () => {
    const order = await desks(10);
    const a = await draftOf(order);
    expect(await office.editBillLine((await office.billLines(a))[0].id, { price: 102 })).toMatchObject({ ok: true });
    await office.withPaper(a);
    expect(await office.accept(a)).toMatchObject({ ok: true });
    await office.posted(await office.draftPurchaseBill({ lines: [{ order_line: order.line, quantity: 10 }] }));
    const answer = await office.postBill(a);
    expect(answer).toMatchObject(NEEDS_ACCEPTANCE);
    expect(answer.message).toMatch(/20 DESK would be billed, and at most 10/);
    expect(answer.message).not.toContain('102'); // that was accepted
    expect(await office.owed()).toBe(1000);
    expect(await office.accept(a)).toMatchObject({ ok: true });
    expect(await office.postBill(a)).toMatchObject({ ok: true });
    expect(await office.progress(order.line)).toEqual({ billed: 20, to_bill: 0, not_here: 10 });
    expect(await office.owed()).toBe(2020);
  });

  it('EX-03-45 dearer in another unit', async () => {
    const order = await office.bought({ lines: [{ item: 'SCREW', quantity: 2, unit: UNITS.box, price: 8 }] });
    await office.came(order.lines[0], 400);
    const bill = async (price: number) => office.withPaper(await office.draftPurchaseBill({ lines: [{ order_line: order.lines[0], quantity: 400, unit: UNITS.piece, price }] }));
    const answer = await office.postBill(await bill(0.041));
    expect(answer).toMatchObject(NEEDS_ACCEPTANCE);
    expect(answer.message).toMatch(/0\.041.*0\.04\b/);
    expect(await office.postBill(await bill(0.04))).toMatchObject({ ok: true });
  });

  it('EX-03-46 ten bills of one order, one after the other', async () => {
    const order = await desks(10);
    for (let i = 0; i < 10; i++) await office.posted(await office.draftPurchaseBill({ lines: [{ order_line: order.line, quantity: 1, price: 100 }] }));
    expect(await office.owed()).toBe(1000);
    expect(await office.progress(order.line)).toEqual({ billed: 10, to_bill: 0, not_here: 0 });
  });

  it('EX-03-56 the bill comes first', async () => {
    const order = await desks(10, { came: 0, price: 50 });
    const draft = await office.draftPurchaseBill({ bill_date: day(-5), lines: [{ order_line: order.line, quantity: 10 }] });
    await office.posted(draft, { total: 500 });
    expect(await office.progress(order.line)).toEqual({ billed: 10, to_bill: 0, not_here: 10 });
    await office.came(order.line, 10, { date: day(-2) });
    expect(await office.progress(order.line)).toEqual({ billed: 10, to_bill: 0, not_here: 0 });
    expect(await office.owed()).toBe(500);
  });

  it('EX-03-91 tax on three lines', async () => {
    const tax = await office.rate(7.25);
    const orders = [];
    for (let i = 0; i < 3; i++) orders.push(await desks(1, { price: 0.99, tax }));
    const [draft, ...others] = await office.made(office.bill(orders));
    expect(others).toEqual([]);
    await office.posted(draft);
    expect(await office.sums(draft)).toEqual([2.97, 0.22, 3.19]);
  });

  it('EX-03-96 an order that is billed ahead', async () => {
    const order = await desks(10, { came: 0 });
    await office.posted(await office.draftPurchaseBill({ lines: [{ order_line: order.line, quantity: 10, price: 100 }] }));
    await office.did('purchase', 'reopen', order);
    expect(await office.call('purchasing', 'DELETE', `/data/erp_purchase_order_line/${order.line}`)).toMatchObject({ ok: false });
    await office.editOrderLine('purchase', order.line, { quantity: 4 });
    expect(await office.act('purchase', 'confirm', order)).toMatchObject({ ok: false });
    expect(await office.act('purchase', 'cancel', order)).toMatchObject({ ok: false });
    await office.editOrderLine('purchase', order.line, { quantity: 10 });
    await office.did('purchase', 'confirm', order);
    expect(await office.progress(order.line)).toEqual({ billed: 10, to_bill: 0, not_here: 10 });
    await office.did('purchase', 'close', order);
    expect(await office.progress(order.line)).toEqual({ billed: 10, to_bill: 0, not_here: 10 });
    expect(await office.owed()).toBe(1000);
  });

  it('rule 31: a line that is billed for more than it orders is confirmed again, and only a lower quantity is refused', async () => {
    const order = await desks(10);
    const draft = await office.withPaper(await office.draftPurchaseBill({ lines: [{ order_line: order.line, quantity: 12, price: 100 }] }));
    expect(await office.postBill(draft)).toMatchObject(NEEDS_ACCEPTANCE);
    expect(await office.accept(draft)).toMatchObject({ ok: true });
    expect(await office.postBill(draft)).toMatchObject({ ok: true });
    await office.did('purchase', 'reopen', order);
    await office.did('purchase', 'confirm', order);
    // Raised, lowered though not below what came, raised, lowered to what is billed, and lowered below it.
    for (const [quantity, ok] of [[11, true], [10, false], [13, true], [12, true], [11, false]] as const) {
      // After a refusal the order is still open.
      if (quantity !== 13) await office.did('purchase', 'reopen', order);
      await office.editOrderLine('purchase', order.line, { quantity });
      expect(await office.act('purchase', 'confirm', order), `confirmed with ${quantity}`).toMatchObject({ ok });
    }
    await office.editOrderLine('purchase', order.line, { quantity: 12 });
    await office.did('purchase', 'confirm', order);
    expect(await office.progress(order.line)).toEqual({ billed: 12, to_bill: 0, not_here: 2 });
  });

  it.each([[33.29, true], [33.28, false]])('EX-03-101 a cent on the paper: %d', async (amount, enough) => {
    const draft = await office.draftPurchaseBill({ lines: [{ quantity: 1, price: 33.34 }] });
    expect(await office.editBillLine(draft.lines[0], { amount })).toMatchObject({ ok: true });
    expect(await office.sums(draft)).toEqual([amount, 0, amount]);
    await office.withPaper(draft);
    expect(await office.postBill(draft)).toMatchObject(enough ? { ok: true } : NEEDS_ACCEPTANCE);
    if (enough) expect(await office.owed()).toBe(33.29);
  });

  it('EX-03-143 settled outside, without a number', async () => {
    const order = await desks(10, { tax: await office.rate(7.25) });
    const [draft] = await office.made(office.settle([order.line]));
    expect(await office.head(draft)).toMatchObject({ kind: 'settled_outside', note: 'Billed in the old system.' });
    expect(await office.postBill(draft)).toMatchObject({ status: 403, code: 'MONEY_FOR_MANAGER' });
    expect(await office.postBill(draft, 'accountsManager')).toMatchObject({ ok: true });
    expect(await office.sums(draft)).toEqual([1000, 72.5, 1072.5]);
    expect(await office.openItems()).toEqual([]);
    expect(await office.progress(order.line)).toEqual({ billed: 10, to_bill: 0, not_here: 0 });
  });

  it('EX-03-122 a plain receipt billed in part', async () => {
    const movement = await office.receive('MAIN', [{ item: 'DESK', quantity: 6, unit_cost: 10.001 }], { supplier: office.idOf('MILL') });
    const [draft] = await office.made(office.billGoods(movement));
    expect(await office.sums(draft)).toEqual([60.01, 0, 60.01]);
    expect(await office.editBillLine((await office.billLines(draft))[0].id, { quantity: 3, price: 10.5 })).toMatchObject({ ok: true });
    await office.withPaper(draft, { total: 31.5 });
    expect(await office.postBill(draft)).toMatchObject(NEEDS_ACCEPTANCE);
    expect(await office.accept(draft)).toMatchObject({ ok: true });
    expect(await office.postBill(draft)).toMatchObject({ ok: true });
    expect(await office.owed()).toBe(31.5);
    expect(await office.progress(movement.lines[0], 'erp_stock_movement_line')).toEqual({ billed: 3, to_bill: 3, not_here: 0 });
  });

  describe('EX-03-144 a paper for goods that came without an order', () => {
    const draft = async () => {
      const movement = await office.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 20 }], { supplier: office.idOf('MILL') });
      const [bill] = await office.made(office.billGoods(movement));
      expect(await office.lines(bill)).toEqual([[10, 'H87', 20, 200]]);
      return { ...bill, line: (await office.billLines(bill))[0].id as string };
    };

    it('at 21.00', async () => {
      const bill = await draft();
      expect(await office.editBillLine(bill.line, { price: 21 })).toMatchObject({ ok: true });
      await office.withPaper(bill, { total: 210 });
      expect(await office.postBill(bill)).toMatchObject(NEEDS_ACCEPTANCE);
      expect(await office.accept(bill)).toMatchObject({ ok: true });
      expect(await office.postBill(bill)).toMatchObject({ ok: true });
      expect(await office.owed()).toBe(210);
    });

    it('at 19.50', async () => {
      const bill = await draft();
      expect(await office.editBillLine(bill.line, { price: 19.5 })).toMatchObject({ ok: true });
      await office.posted(bill, { total: 195 });
      expect(await office.owed()).toBe(195);
    });

    it('with tax', async () => {
      const bill = await draft();
      expect(await office.editBillLine(bill.line, { tax_rate: office.idOf(await office.rate(7.25)) })).toMatchObject({ ok: true });
      await office.posted(bill, { total: 214.5 });
      expect(await office.sums(bill)).toEqual([200, 14.5, 214.5]);
    });
  });

  it('EX-03-164 brought over, and found again', async () => {
    const opening = await office.draftPurchaseBill({ kind: 'opening', opening_amount: 1200, due_date: day(-12) }, 'accountsManager');
    const without = await office.postBill(opening, 'accountsManager');
    expect(without).toMatchObject(NOT_POSTED);
    expect(without.message).toContain('number');
    expect(await office.editBill(opening, { supplier_bill_number: 'INV-778' })).toMatchObject({ ok: true });
    expect(await office.postBill(opening, 'accountsManager')).toMatchObject({ ok: true });
    expect((await office.openItems()).map(({ kind, open_amount, due_date }) => [kind, Number(open_amount), String(due_date).slice(0, 10)])).toEqual([['opening', 1200, day(-12)]]);

    const movement = await office.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 120 }], { supplier: office.idOf('MILL') });
    const [later] = await office.made(office.billGoods(movement));
    await office.withPaper(later, { number: 'inv-778 ', total: 1200 });
    const taken = await office.postBill(later);
    expect(taken).toMatchObject(NOT_POSTED);
    expect(taken.message).toContain('INV-778');
    expect(taken.message).toContain((await office.head(opening)).bill_number);
    expect(await office.owed()).toBe(1200);
  });

  it("EX-03-164 a customer's opening that is brought over twice", async () => {
    const opening = () => office.draftSalesBill({ kind: 'opening', opening_amount: 700, reference: '2026-0815' }, 'accountsManager');
    const post = ({ id }: { id: string }) => office.press('erp_sales_bill', 'erp_post_sales_bill', id, 'accountsManager');
    expect(await post(await opening())).toMatchObject({ ok: true });
    const again = await post(await opening());
    expect(again).toMatchObject(NOT_POSTED);
    expect(again.message).toContain('2026-0815');
  });

  it('EX-03-172 bought without an order, and taken back', async () => {
    const movement = await office.receive('MAIN', [{ item: 'DESK', quantity: 5, unit_cost: 20 }], { supplier: office.idOf('MILL') });
    const [draft] = await office.made(office.billGoods(movement));
    await office.posted(draft);
    expect(await office.progress(movement.lines[0], 'erp_stock_movement_line')).toEqual({ billed: 5, to_bill: 0, not_here: 0 });
    expect(await office.press('erp_stock_movement', 'erp_reverse_movement', movement.id, 'manager')).toMatchObject({ ok: true });
    expect(await office.progress(movement.lines[0], 'erp_stock_movement_line')).toEqual({ billed: 5, to_bill: 0, not_here: 5 });
  });

  it('EX-03-212 how far an order is billed: closed short, and nothing billed', async () => {
    const order = await desks(100, { came: 60, price: 11.8 });
    const says = async ({ id }: { id: string }) => (await office.rows('erp_purchase_order', { id }))[0].billed;
    const { did } = confirming(office);
    expect(await says(order)).toBe('nothing');
    await office.billed(order);
    expect(await says(order)).toBe('partly');
    await did('purchase', 'close', order);
    expect(await says(order)).toBe('all');
    await did('purchase', 'reopen', order);
    expect(await says(order)).toBe('partly');
    await did('purchase', 'confirm', order);
    expect(await says(order)).toBe('partly');

    const nothing = await desks(100, { came: 0, price: 11.8 });
    await did('purchase', 'close', nothing);
    expect(await says(nothing)).toBe('nothing');
  });

  it('EX-03-21 of a supplier: a bill that nothing paid is reversed', async () => {
    const order = await desks(10);
    const bill = await office.billed(order);
    const reversal = await office.reversed(bill);
    expect(await office.progress(order.line)).toEqual({ billed: 0, to_bill: 10, not_here: 0 });
    expect((await office.openItems()).map((item) => [Number(item.amount), Number(item.open_amount)])).toEqual([[1000, 0], [-1000, 0]]);
    expect(await office.head(bill)).toMatchObject({ status: 'reversed' });
    expect(await office.sums(reversal)).toEqual([-1000, 0, -1000]);
    expect(await office.sums(await office.billed(order))).toEqual([1000, 0, 1000]);
  });
});
