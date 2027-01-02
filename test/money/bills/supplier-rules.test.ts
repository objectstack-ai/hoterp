import { readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day, UNITS } from '../../fixtures/stock-company';
import { openBillingFromSuppliers, type BillingFromSuppliers } from './supplier-acts';

/** What the rules on bills from suppliers refuse, allow and propose, where docs/stages/03/examples.md has no example: rules 53, 54, 59, 60 and 69 to 71 of design.md. */
describe('Bills from suppliers, refused and allowed', () => {
  let office: BillingFromSuppliers;
  beforeAll(async () => {
    office = await openBillingFromSuppliers();
  });
  afterAll(() => office?.close());
  beforeEach(() => office.empty());
  afterEach(async () => {
    await office.billsAddUp();
    await office.ordersAddUp();
    await mayExceed(0);
  });
  const mayExceed = async (may_exceed_percent: number) =>
    expect(await office.call('masterData', 'PATCH', `/data/erp_item/${office.idOf('DESK')}`, { may_exceed_percent })).toMatchObject({ ok: true });

  const desks = async (quantity: number, came = quantity, { price = 100, ...others }: { price?: number | null; [field: string]: unknown } = {}) => {
    const order = await office.bought({ lines: [{ item: 'DESK', quantity, price }], ...others });
    const receipt = came ? await office.came(order.lines[0], came, others.with ? { with: others.with as string } : {}) : undefined;
    return { ...order, line: order.lines[0], receipt: receipt! };
  };
  const only = (drafts: { id: string }[]) => {
    expect(drafts).toHaveLength(1);
    return drafts[0];
  };
  const NOT_POSTED = { status: 409, code: 'BILL_NOT_POSTED' };
  const NEEDS_ACCEPTANCE = { status: 409, code: 'DIFFERENCE_NOT_ACCEPTED' };
  const NOTHING = { status: 409, code: 'NOTHING_TO_BILL' };

  describe('Bill', () => {
    it('on a receipt proposes what it brought, and no more than is to bill', async () => {
      const order = await desks(10, 4);
      const second = await office.came(order.line, 6);
      const draft = only(await office.made(office.billReceipts([order.receipt])));
      expect(await office.lines(draft)).toEqual([[4, 'H87', 100, 400]]);
      const both = only(await office.made(office.billReceipts([order.receipt, second])));
      expect(await office.lines(both)).toEqual([[6, 'H87', 100, 600]]);
      const again = await office.billReceipts([second]);
      expect(again).toMatchObject(NOTHING);
      expect(again.message).toContain((await office.head(draft)).bill_number);
    });

    it('on a receipt proposes what it brought and still keeps', async () => {
      const order = await desks(10, 10);
      const { lines: [first] } = order.receipt;
      const back = await office.cameBack('purchase', order.receipt, { lines: [{ of: first, quantity: 4, replacement: true }] });
      const instead = await office.came(order.line, 4);
      const draft = only(await office.made(office.billReceipts([order.receipt])));
      expect(await office.lines(draft)).toEqual([[6, 'H87', 100, 600]]);
      const rest = only(await office.made(office.billReceipts([instead])));
      expect(await office.lines(rest)).toEqual([[4, 'H87', 100, 400]]);
      for (const { id } of [draft, rest]) expect(await office.call('accounts', 'DELETE', `/data/erp_purchase_bill/${id}`)).toMatchObject({ ok: true });
      // A return that was reversed took nothing away.
      await office.reversedGoods('purchase', instead);
      await office.reversedGoods('purchase', back);
      expect(await office.lines(only(await office.made(office.billReceipts([order.receipt]))))).toEqual([[10, 'H87', 100, 1000]]);
    });

    it('on a receipt of which nothing is left makes no draft, although more came for the order', async () => {
      const order = await desks(10, 4);
      await office.cameBack('purchase', order.receipt, { lines: [{ of: order.receipt.lines[0], quantity: 4, replacement: true }] });
      const second = await office.came(order.line, 6);
      expect(await office.billReceipts([order.receipt])).toMatchObject({ ...NOTHING, message: `Nothing on ${order.number} is to bill.` });
      expect(await office.lines(only(await office.made(office.billReceipts([order.receipt, second]))))).toEqual([[6, 'H87', 100, 600]]);
    });

    it('on a receipt leaves out a return and what was reversed, and says so', async () => {
      const order = await desks(10, 4);
      const back = await office.cameBack('purchase', order.receipt, office.some(order.receipt, 1));
      const wrong = await office.came(order.line, 6);
      await office.reversedGoods('purchase', wrong);
      const answer = await office.billReceipts([order.receipt, back, wrong]);
      expect(answer).toMatchObject({ ok: true, data: { succeeded: [order.receipt.id], failed: [{ id: back.id }, { id: wrong.id }] } });
      expect(answer.data.not_traded).toContain(back.number);
      expect(answer.data.not_traded).toContain(wrong.number);
      expect(await office.lines(only(answer.data.drafts))).toEqual([[3, 'H87', 100, 300]]);
      expect(await office.billReceipts([wrong])).toMatchObject(NOTHING);
    });

    it('passes over a receipt for an order that is being changed, and names the order', async () => {
      const [open, ready] = [await desks(2), await desks(3)];
      await office.did('purchase', 'reopen', open);
      const alone = await office.billReceipts([open.receipt]);
      expect(alone).toMatchObject({ status: 409, code: 'NOTHING_TO_BILL' });
      expect(alone.message).toBe(`Neither confirmed nor closed: ${open.number}.`);
      const both = await office.billReceipts([open.receipt, ready.receipt]);
      expect(await office.sums(only(await office.made(Promise.resolve(both))))).toEqual([300, 0, 300]);
      expect(both.data.not_confirmed).toContain(open.number);
    });

    it('makes one draft of orders with different terms, with those of the supplier, and with those of the orders when they are the same', async () => {
      const [thirty, sixty, own] = [await office.terms('30 days', 30), await office.terms('60 days', 60), await office.terms('7 days', 7)].map((name) => office.idOf(name));
      await office.write('erp_supplier', { id: office.idOf('MILL'), payment_terms: own });
      const [a, b, c] = [await desks(1, 1, { payment_terms: thirty }), await desks(1, 1, { payment_terms: sixty }), await desks(1, 1, { payment_terms: thirty })];
      const mixed = only(await office.made(office.bill([a, b])));
      expect((await office.head(mixed)).payment_terms).toBe(own);
      const d = await desks(1, 1, { payment_terms: thirty });
      expect((await office.head(only(await office.made(office.bill([c, d]))))).payment_terms).toBe(thirty);
    });

    it('makes one for each supplier and currency', async () => {
      await office.exchange('EUR', 0.8, day(-5));
      const orders = [await desks(1), await desks(2, 2, { currency: 'EUR' }), await desks(3, 3, { with: 'PAINTCO' })];
      const drafts = await office.made(office.bill(orders));
      expect(await Promise.all(drafts.map(async (draft) => [office.codeOf((await office.head(draft)).supplier), (await office.head(draft)).currency, (await office.lines(draft))[0][0]])))
        .toEqual([['MILL', 'EUR', 2], ['MILL', 'USD', 1], ['PAINTCO', 'USD', 3]]);
    });

    it('takes goods without an order at their cost, in another currency or without a cost at the price of the supplier', async () => {
      await office.create('purchasing', 'erp_supplier_item', { supplier: office.idOf('MILL'), item: office.idOf('DESK'), currency: 'USD', unit: 'H87', price: 95 });
      const receive = (unit_cost?: number) => office.receive('MAIN', [{ item: 'DESK', quantity: 2, ...(unit_cost ? { unit_cost } : {}) }], { supplier: office.idOf('MILL') });
      expect(await office.lines(only(await office.made(office.billGoods(await receive(90)))))).toEqual([[2, 'H87', 90, 180]]);
      expect(await office.lines(only(await office.made(office.billGoods(await receive()))))).toEqual([[2, 'H87', 95, 190]]);
      await office.write('erp_supplier', { id: office.idOf('MILL'), currency: 'EUR' });
      await office.exchange('EUR', 0.8, day(-5));
      const draft = only(await office.made(office.billGoods(await receive(90))));
      expect(await office.lines(draft)).toEqual([[2, 'H87', null, 0]]);
      // No price is known for euros: the paper's is entered, and somebody accepts it.
      const answer = await office.postBill(await office.withPaper(draft, { total: 0 }));
      expect(answer).toMatchObject(NOT_POSTED);
      expect(await office.editBillLine((await office.billLines(draft))[0].id, { price: 70 })).toMatchObject({ ok: true });
      await office.withPaper(draft, { number: 'M-1' });
      expect(await office.postBill(draft)).toMatchObject(NEEDS_ACCEPTANCE);
      await office.write('erp_supplier', { id: office.idOf('MILL'), currency: null });
    });
  });

  describe('Post', () => {
    it("needs the number and the total of the paper, and says so together", async () => {
      const draft = await office.draftPurchaseBill({ lines: [{ quantity: 1, price: 10 }] });
      const answer = await office.postBill(draft);
      expect(answer).toMatchObject(NOT_POSTED);
      expect(answer.message!.split('\n')).toHaveLength(3);
    });

    it('refuses goods of another supplier, of an order that is being changed, and in another currency', async () => {
      await office.exchange('EUR', 0.8, day(-5));
      const order = await desks(5);
      const bill = async (values: Record<string, unknown>) => office.withPaper(await office.draftPurchaseBill({ ...values, lines: [{ order_line: order.line, quantity: 1 }] }));
      expect((await office.postBill(await bill({ with: 'PAINTCO' }))).message).toMatch(/Line 1\b.*Mill/);
      expect((await office.postBill(await bill({ currency: 'EUR' }))).message).toMatch(/Line 1\b.*USD/);
      await office.did('purchase', 'reopen', order);
      expect((await office.postBill(await bill({}))).message).toContain(order.number);
      expect(await office.progress(order.line)).toEqual({ billed: 0, to_bill: 5, not_here: 0 });
    });

    it('takes the price, the tax rate and the discount of the paper, and what came beyond the order', async () => {
      await mayExceed(10);
      const tax = await office.rate(20);
      const order = await desks(10, 11);
      const draft = await office.draftPurchaseBill({ lines: [{ order_line: order.line, quantity: 11, price: 110, discount: 10, tax }] });
      await office.posted(draft);
      expect(await office.sums(draft)).toEqual([1089, 217.8, 1306.8]);
    });

    it('counts all lines of a bill, and what is billed already, against the order', async () => {
      const order = await desks(10);
      const line = (quantity: number) => ({ order_line: order.line, quantity, price: 100 });
      expect((await office.postBill(await office.withPaper(await office.draftPurchaseBill({ lines: [line(6), line(5)] })))).message).toMatch(/1, 2\b.*\b11 DESK/);
      await office.posted(await office.draftPurchaseBill({ lines: [line(6), line(4)] }));
      expect(await office.postBill(await office.withPaper(await office.draftPurchaseBill({ lines: [line(1)] })))).toMatchObject(NEEDS_ACCEPTANCE);
    });

    it('needs somebody for an order line without a price', async () => {
      const order = await desks(1, 1, { price: null });
      const draft = await office.withPaper(await office.draftPurchaseBill({ lines: [{ order_line: order.line, quantity: 1, price: 5 }] }));
      expect(await office.postBill(draft)).toMatchObject(NEEDS_ACCEPTANCE);
      expect(await office.accept(draft)).toMatchObject({ ok: true });
      expect(await office.postBill(draft)).toMatchObject({ ok: true });
    });

    // 4 at 33.33, 3 at 34, and 99.99 less 10 %.
    it.each<[string, Record<string, number>, number]>([['quantity', { quantity: 4 }, 133.32], ['price', { price: 34 }, 102], ['discount', { discount: 10 }, 89.99]])(
      'works an amount that was typed over out again when the %s changes', async (_, change, amount) => {
        const draft = await office.draftPurchaseBill({ lines: [{ quantity: 3, price: 33.33 }] });
        const { id } = (await office.billLines(draft))[0];
        expect(await office.editBillLine(id, { amount: 100 })).toMatchObject({ ok: true });
        expect(await office.editBillLine(id, { description: 'As on the paper' })).toMatchObject({ ok: true });
        expect((await office.billLines(draft))[0]).toMatchObject({ amount: 100, amount_typed: true });
        expect(await office.editBillLine(id, change)).toMatchObject({ ok: true });
        expect((await office.billLines(draft))[0]).toMatchObject({ amount, amount_typed: false });
      });

    it('refuses the number of an opening item to a bill, and that of a bill to a credit that is brought over only when it is one', async () => {
      const opening = (opening_amount: number, supplier_bill_number: string) => office.draftPurchaseBill({ kind: 'opening', opening_amount, supplier_bill_number }, 'accountsManager');
      const post = async (draft: { id: string }) => office.postBill(draft, 'accountsManager');
      await office.posted(await office.draftPurchaseBill({ lines: [{ quantity: 1, price: 10 }] }), { number: 'A-1' });
      expect(await post(await opening(100, 'a-1'))).toMatchObject(NOT_POSTED);
      expect(await post(await opening(-100, 'a-1'))).toMatchObject({ ok: true });
      expect(await post(await opening(100, 'B-1'))).toMatchObject({ ok: true });
      expect(await post(await opening(-100, 'B-1'))).toMatchObject(NOT_POSTED);
      expect((await office.openItems()).find(({ amount, kind }) => kind === 'opening' && Number(amount) > 0)?.due_date?.slice(0, 10)).toBe(day());
    });

    it('of ticked bills posts each by itself', async () => {
      const [good, bad] = [await office.withPaper(await office.draftPurchaseBill({ lines: [{ quantity: 1, price: 10 }] })), await office.draftPurchaseBill({ lines: [{ quantity: 1, price: 10 }] })];
      expect(await office.pressTicked('erp_purchase_bill', 'erp_post_purchase_bill', [good.id, bad.id], 'accounts')).toMatchObject({ ok: true, data: { succeeded: [good.id], failed: [{ id: bad.id }] } });
    });
  });

  /** The form hides these fields, and the API does not. With them goods would be billed and still be *to bill*. */
  describe.each(['a bill', 'what was settled outside'])('A field that only a credit has, on %s', (kind) => {
    const made = async (order: { line: string }) => (kind === 'a bill' ? office.withPaper(await office.draftPurchaseBill({ lines: [{ order_line: order.line, quantity: 5 }] })) : only(await office.made(office.settle([order.line]))));
    it.each(['price_only', 'credited_line'])('%s is refused', async (field) => {
      const order = await desks(10, 5);
      const other = await office.posted(await office.draftPurchaseBill({ lines: [{ quantity: 1, price: 10 }] }));
      const draft = await made(order);
      const line = (await office.billLines(draft))[0];
      const value = field === 'price_only' ? true : (await office.billLines(other))[0].id;
      expect(await office.editBillLine(line.id, { [field]: value }, 'accountsManager')).toMatchObject({ status: 409, message: expect.stringContaining('for the lines of a credit') });
      expect(await office.postBill(draft, 'accountsManager')).toMatchObject({ ok: true });
      expect(await office.progress(order.line)).toEqual({ billed: 5, to_bill: 0, not_here: 0 });
    });
  });

  it('a line that was entered for a credit is not posted on what is now a bill', async () => {
    const order = await desks(5);
    const bill = await office.posted(await office.draftPurchaseBill({ lines: [{ order_line: order.line, quantity: 5 }] }));
    const [{ id: credited_line }] = await office.billLines(bill);
    const credit = await office.draftPurchaseBill({ kind: 'credit', lines: [{ order_line: order.line, credited_line, price_only: true, quantity: 1, price: 100 }] });
    expect(await office.editBill(credit, { kind: 'bill' })).toMatchObject({ ok: true });
    expect(await office.postBill(await office.withPaper(credit))).toMatchObject({ status: 409, code: 'BILL_NOT_POSTED', message: expect.stringMatching(/Line 1: it was entered for a credit/) });
    expect(await office.progress(order.line)).toEqual({ billed: 5, to_bill: 0, not_here: 0 });
  });

  describe('Accept Difference', () => {
    const dearer = async () => office.withPaper(await office.draftPurchaseBill({ lines: [{ order_line: (await desks(1)).line, quantity: 1, price: 101 }] }));

    it('is for Purchasing and the accounts manager, and only where there is a difference', async () => {
      const draft = await dearer();
      expect(await office.accept(draft, 'accounts')).toMatchObject({ status: 403 });
      expect(await office.accept(draft, 'accountsManager')).toMatchObject({ ok: true });
      const agreed = await office.withPaper(await office.draftPurchaseBill({ lines: [{ quantity: 1, price: 10 }] }));
      expect(await office.accept(agreed)).toMatchObject({ status: 409, code: 'NO_DIFFERENCE' });
      expect(await office.postBill(draft)).toMatchObject({ ok: true });
      expect(await office.accept(draft)).toMatchObject({ status: 409, code: 'ALREADY_POSTED' });
    });

    it.each<[string, (draft: { id: string; }) => Promise<unknown>]>([
      ['the bill', (draft) => office.editBill(draft, { note: 'Asked them.' })],
      ['a line', async (draft) => office.editBillLine((await office.billLines(draft))[0].id, { price: 102 })],
      ['a new line', (draft) => office.addBillLine(draft, { category: office.idOf('Freight'), quantity: 1, price: 1 })],
      ['a deleted line', async (draft) => office.call('accounts', 'DELETE', `/data/erp_purchase_bill_line/${(await office.billLines(draft))[0].id}`)],
    ])('is taken back by a change of %s', async (_, change) => {
      const draft = await dearer();
      expect(await office.accept(draft)).toMatchObject({ ok: true });
      expect(await change(draft)).toMatchObject({ ok: true });
      expect((await office.head(draft)).difference_accepted_by ?? null).toBeNull();
    });

    it('holds when less is beyond the order by now, and not when the order was changed', async () => {
      const order = await desks(10);
      const others = [];
      for (let i = 0; i < 2; i++) others.push(await office.posted(await office.draftPurchaseBill({ lines: [{ order_line: order.line, quantity: 5 }] })));
      const draft = await office.withPaper(await office.draftPurchaseBill({ lines: [{ order_line: order.line, quantity: 10, price: 101 }] }));
      expect(await office.accept(draft)).toMatchObject({ ok: true });
      await office.reversed(others[0]);
      await office.did('purchase', 'reopen', order);
      await office.editOrderLine('purchase', order.line, { price: 99 });
      await office.did('purchase', 'confirm', order);
      const answer = await office.postBill(draft);
      expect(answer).toMatchObject({ status: 409, code: 'DIFFERENCE_NOT_ACCEPTED', message: expect.stringMatching(/101 for DESK is more than the 99/) });
      expect(answer.message).not.toContain('would be billed');
      expect(await office.accept(draft)).toMatchObject({ ok: true });
      expect(await office.postBill(draft)).toMatchObject({ ok: true });
    });

    it('is needed again when the order loses its price, or gets one that is lower than that of the bill', async () => {
      const order = await desks(10);
      const ordered = async (price: number | null) => {
        await office.did('purchase', 'reopen', order);
        await office.editOrderLine('purchase', order.line, { price });
        await office.did('purchase', 'confirm', order);
      };
      const bill = async () => office.withPaper(await office.draftPurchaseBill({ lines: [{ order_line: order.line, quantity: 1, price: 101 }] }));
      const dear = await bill();
      expect(await office.accept(dear)).toMatchObject({ ok: true });
      await ordered(null);
      expect(await office.postBill(dear)).toMatchObject({ status: 409, code: 'DIFFERENCE_NOT_ACCEPTED' });
      const unpriced = await bill();
      expect(await office.accept(unpriced)).toMatchObject({ ok: true });
      await ordered(100);
      expect(await office.postBill(unpriced)).toMatchObject({ status: 409, code: 'DIFFERENCE_NOT_ACCEPTED' });
      await ordered(101);
      expect(await office.postBill(unpriced)).toMatchObject({ ok: true });
    });
  });

  describe('Settled Outside', () => {
    it.each([0, 500])('of goods without a price needs only the amount that they were billed for there, here %d', async (amount) => {
      const order = await desks(2, 2, { price: null });
      const draft = only(await office.made(office.settle([order.line])));
      const line = (await office.billLines(draft))[0];
      expect(line).toMatchObject({ price: null, amount: null });
      expect(await office.postBill(draft, 'accountsManager')).toMatchObject({ status: 409, code: 'BILL_NOT_POSTED', message: expect.stringMatching(/Line 1: enter a price/) });
      expect(await office.editBillLine(line.id, { amount }, 'accountsManager')).toMatchObject({ ok: true });
      expect(await office.postBill(draft, 'accountsManager')).toMatchObject({ ok: true });
      expect(await office.sums(draft)).toEqual([amount, 0, amount]);
      expect(await office.progress(order.line)).toEqual({ billed: 2, to_bill: 0, not_here: 0 });
    });

    it('needs a note, and somebody who may post it', async () => {
      const order = await desks(4);
      const press = (note: string, by: 'accounts' | 'accountsManager' = 'accountsManager') => office.pressTicked('erp_purchase_order_line', 'erp_settle_purchase_lines', [order.line], by, { note });
      expect(await press('Gift', 'accounts')).toMatchObject({ status: 403 });
      expect(await press(' ')).toMatchObject({ ok: false });
      expect(await press('Gift')).toMatchObject({ ok: true });
    });

    it('takes goods that were bought without an order, needs no paper and no acceptance, and gives them back to bill when it is reversed', async () => {
      const movement = await office.receive('MAIN', [{ item: 'DESK', quantity: 3, unit_cost: 20 }], { supplier: office.idOf('MILL') });
      const draft = only(await office.made(office.settle(movement.lines, 'erp_stock_movement_line')));
      expect(await office.editBillLine((await office.billLines(draft))[0].id, { price: 25 }, 'accountsManager')).toMatchObject({ ok: true });
      expect(await office.postBill(draft, 'accountsManager')).toMatchObject({ ok: true });
      expect(await office.progress(movement.lines[0], 'erp_stock_movement_line')).toEqual({ billed: 3, to_bill: 0, not_here: 0 });
      expect(await office.openItems()).toEqual([]);
      await office.reversed(draft);
      expect(await office.progress(movement.lines[0], 'erp_stock_movement_line')).toEqual({ billed: 0, to_bill: 3, not_here: 0 });
    });
  });

  describe('Billed, not here', () => {
    it('follows a return and a reversed receipt, and comes down when more comes', async () => {
      const order = await desks(10, 6);
      await office.posted(await office.draftPurchaseBill({ lines: [{ order_line: order.line, quantity: 6, price: 100 }] }));
      await office.cameBack('purchase', order.receipt, office.some(order.receipt, 2));
      expect(await office.progress(order.line)).toEqual({ billed: 6, to_bill: 0, not_here: 2 });
      const more = await office.came(order.line, 3);
      expect(await office.progress(order.line)).toEqual({ billed: 6, to_bill: 1, not_here: 0 });
      await office.reversedGoods('purchase', more);
      expect(await office.progress(order.line)).toEqual({ billed: 6, to_bill: 0, not_here: 2 });
    });
  });

  it.each([[47.12, true], [47.13, false]])('a tax of 46.66 may be 1 percent off, typed as %d', async (typed, enough) => {
    const draft = await office.draftPurchaseBill({ lines: [{ quantity: 1, price: 233.3, tax: await office.rate(20) }] });
    expect(await office.sums(draft)).toEqual([233.3, 46.66, 279.96]);
    expect(await office.typeTax(draft, typed)).toMatchObject({ ok: true });
    await office.withPaper(draft);
    expect(await office.postBill(draft)).toMatchObject(enough ? { ok: true } : { ...NEEDS_ACCEPTANCE, message: expect.stringMatching(/47\.13 is too far from 46\.66/) });
  });

  it('more than came without an order has to be accepted', async () => {
    const movement = await office.receive('MAIN', [{ item: 'DESK', quantity: 5, unit_cost: 20 }], { supplier: office.idOf('MILL') });
    const draft = only(await office.made(office.billGoods(movement)));
    const [line] = await office.billLines(draft);
    expect(await office.editBillLine(line.id, { quantity: 6 })).toMatchObject({ ok: true });
    await office.withPaper(draft);
    expect(await office.postBill(draft)).toMatchObject({ ...NEEDS_ACCEPTANCE, message: expect.stringMatching(/6 DESK would be billed, and at most 5 are here or still to come/) });
    expect(await office.accept(draft)).toMatchObject({ ok: true });
    expect(await office.postBill(draft)).toMatchObject({ ok: true });
  });

  describe('Reverse and the due date', () => {
    it('keeps what stood on the paper, with the opposite amounts', async () => {
      const tax = await office.rate(20);
      const draft = await office.draftPurchaseBill({ lines: [{ quantity: 1, price: 100, tax }] });
      expect(await office.typeTax(draft, 20.01)).toMatchObject({ ok: true });
      await office.posted(draft, { number: 'M-9' });
      const reversal = await office.reversed(draft);
      expect(await office.sums(reversal)).toEqual([-100, -20.01, -120.01]);
      expect(await office.head(reversal)).toMatchObject({ status: 'reversal', supplier_bill_number: 'M-9', total_on_paper: -120.01 });
      expect(await office.owed()).toBe(0);
      expect(await office.reverseBill(draft)).toMatchObject({ code: 'ALREADY_REVERSED' });
      expect(await office.reverseBill(await office.posted(await office.draftPurchaseBill({ lines: [{ quantity: 1, price: 1 }] })), undefined, 'accounts')).toMatchObject({ status: 403 });
    });

    it('has the opposite company amounts when no rate is left, and so has that of a credit (rule 59)', async () => {
      const { id: rate } = await office.exchange('EUR', 0.8, day(-10));
      const bill = await office.posted(await office.draftPurchaseBill({ currency: 'EUR', bill_date: day(-5), lines: [{ quantity: 1, price: 100 }, { quantity: 1, price: 33.33 }] }));
      const credit = await office.posted(await office.draftPurchaseBill({ kind: 'credit', currency: 'EUR', bill_date: day(-5), lines: [{ quantity: 1, price: 33.33 }] }));
      expect(await office.call('accountsManager', 'DELETE', `/data/sys_exchange_rate/${rate}`)).toMatchObject({ ok: true });
      for (const [document, amounts] of [[credit, [41.66, 41.66]], [bill, [166.66, 125, 41.66]]] as const) {
        const reversal = await office.reversed(document);
        const kept = async ({ id }: { id: string }) => [await office.head({ id }), ...(await office.billLines({ id }))].map(({ company_amount, exchange_rate }) => [Number(company_amount), Number(exchange_rate)]);
        expect([await kept(document), await kept(reversal)]).toEqual([amounts.map((amount) => [amount, 0.8]), amounts.map((amount) => [-amount, 0.8])]);
      }
    });

    it('moves the due date of the bill and of what is open', async () => {
      const bill = await office.posted(await office.draftPurchaseBill({ lines: [{ quantity: 1, price: 100 }] }));
      expect(await office.press('erp_purchase_bill', 'erp_change_purchase_bill_due_date', bill.id, 'accounts', { due_date: day(20) })).toMatchObject({ ok: true });
      expect([(await office.head(bill)).due_date, (await office.openItems())[0].due_date].map((date) => String(date).slice(0, 10))).toEqual([day(20), day(20)]);
    });
  });

  describe('Pay', () => {
    const owedTo = async (price: number, values: Record<string, unknown> = {}) => {
      const bill = await office.posted(await office.draftPurchaseBill({ ...values, lines: [{ quantity: 1, price }] }));
      return (await office.rows('erp_payable', { source_record: bill.id }))[0].id as string;
    };
    const paid = async ({ id }: { id: string }) => ({
      ...(await office.rows('erp_supplier_payment', { id }))[0],
      lines: (await office.rows('erp_supplier_payment_line', { supplier_payment: id })).sort((a, b) => a.line_number - b.line_number).map((line) => [line.payable, Number(line.amount)]),
    });

    it('makes one draft for each supplier and currency, of what is open and on no other draft', async () => {
      const [a, b, other] = [await owedTo(100, { due_date: day(9) }), await owedTo(50, { due_date: day(3) }), await owedTo(70, { with: 'PAINTCO' })];
      const credit = await office.draftPurchaseBill({ kind: 'opening', opening_amount: -30, supplier_bill_number: 'CR-1' }, 'accountsManager');
      expect(await office.postBill(credit, 'accountsManager')).toMatchObject({ ok: true });
      const back = (await office.rows('erp_payable', { source_record: credit.id }))[0].id as string;
      const answer = await office.pay([a, b, other, back]);
      expect(answer).toMatchObject({ ok: true, data: { drafts: [{ amount: '120.00', lines: 3 }, { amount: '70.00', lines: 1 }], failed: [] } });
      const [mill, paintco] = await Promise.all(answer.data.drafts.map(paid));
      expect(mill).toMatchObject({ status: 'draft', kind: 'paid', supplier: office.idOf('MILL'), money_account: office.idOf('Bank'), lines: [[b, 50], [a, 100], [back, 30]] });
      expect(Number(mill.amount)).toBe(120);
      expect(paintco).toMatchObject({ supplier: office.idOf('PAINTCO'), lines: [[other, 70]] });
      const again = await office.pay([a]);
      expect(again).toMatchObject({ status: 409, code: 'NO_PAYMENT_MADE' });
      expect(again.message).toContain(mill.payment_number);
    });

    it('pays what is left beside a draft that pays and writes off a part', async () => {
      const bill = await owedTo(300);
      const [first] = (await office.pay([bill])).data.drafts as { id: string }[];
      const [line] = await office.rows('erp_supplier_payment_line', { supplier_payment: first.id });
      const values = { amount: 100, written_off: 20, write_off_reason: 'early_payment_discount' };
      expect(await office.call('accounts', 'PATCH', `/data/erp_supplier_payment_line/${line.id}`, values)).toMatchObject({ ok: true });
      const answer = await office.pay([bill]);
      expect(answer).toMatchObject({ ok: true, data: { drafts: [{ amount: '180.00', lines: 1 }] } });
      expect((await paid(answer.data.drafts[0])).lines).toEqual([[bill, 180]]);
    });

    it('says when credits cover what was ticked', async () => {
      const bill = await owedTo(10);
      const credit = await office.draftPurchaseBill({ kind: 'opening', opening_amount: -30, supplier_bill_number: 'CR-1' }, 'accountsManager');
      expect(await office.postBill(credit, 'accountsManager')).toMatchObject({ ok: true });
      const answer = await office.pay([bill, (await office.rows('erp_payable', { source_record: credit.id }))[0].id]);
      expect(answer).toMatchObject({ status: 409, code: 'NO_PAYMENT_MADE' });
      expect(await office.rows('erp_supplier_payment')).toEqual([]);
    });

    it('names the bills whose goods are not here', async () => {
      const order = await desks(10, 6);
      const item = async (quantity: number) => {
        const bill = await office.posted(await office.draftPurchaseBill({ lines: [{ order_line: order.line, quantity, price: 100 }] }));
        return { number: (await office.head(bill)).bill_number as string, id: (await office.rows('erp_payable', { source_record: bill.id }))[0].id as string };
      };
      const [first, second] = [await item(5), await item(4)];
      const answer = await office.pay([first.id, second.id]);
      expect(answer).toMatchObject({ ok: true });
      // The 6 that came are laid on the first bill first.
      expect(answer.data.not_here).toBe(`${second.number}: 3 DESK`);
      expect(answer.data).not.toHaveProperty('redirectUrl'); // the dialog has to be read
    });
  });

  it('a bill in boxes is worked out in pieces', async () => {
    const order = await office.bought({ lines: [{ item: 'SCREW', quantity: 2, unit: UNITS.box, price: 8 }] });
    await office.came(order.lines[0], 400);
    const draft = only(await office.made(office.bill(order)));
    expect(await office.lines(draft)).toEqual([[2, UNITS.box, 8, 16]]);
    await office.posted(draft);
    expect(await office.progress(order.lines[0])).toEqual({ billed: 400, to_bill: 0, not_here: 0 });
  });

  it('a draft may name a line in another unit that was added to a reopened order: it has no price before the order is confirmed again', async () => {
    const order = await office.bought({ lines: [{ item: 'SCREW', quantity: 100, price: 1 }] });
    expect(await office.press('erp_purchase_order', 'erp_reopen_purchase_order', order.id, 'purchasing')).toMatchObject({ ok: true });
    const added = await office.create('purchasing', 'erp_purchase_order_line', { purchase_order: order.id, item: office.idOf('SCREW'), warehouse: office.idOf('MAIN'), quantity: 2, unit: 'XBX', price: 40 });
    const bill = await office.draftPurchaseBill({ lines: [{ order_line: added.id, quantity: 1 }, { order_line: added.id, quantity: 1, unit: 'XBX' }, { order_line: added.id, quantity: 1, unit: 'H87' }] });
    const lines = (await office.rows('erp_purchase_bill_line', { purchase_bill: bill.id })).sort((one, other) => Number(one.line_number) - Number(other.line_number));
    expect(lines.map(({ unit, base_quantity, price }) => [unit, base_quantity, price ?? null])).toEqual([['XBX', 200, null], ['XBX', 200, null], ['H87', 1, null]]);
  });

  it('is not posted when the unit holds something else on the order line by now: the line is entered again (rule 51)', async () => {
    const order = await office.bought({ lines: [{ item: 'SCREW', quantity: 100, price: 1 }] });
    expect(await office.press('erp_purchase_order', 'erp_reopen_purchase_order', order.id, 'purchasing')).toMatchObject({ ok: true });
    const added = await office.create('purchasing', 'erp_purchase_order_line', { purchase_order: order.id, item: office.idOf('SCREW'), warehouse: office.idOf('MAIN'), quantity: 2, unit: 'XBX', price: 40 });
    const box = { order_line: added.id, quantity: 1, unit: 'XBX', price: 40 };
    const bill = await office.withPaper(await office.draftPurchaseBill({ lines: [box] }));
    await office.unitHolds('SCREW', 'XBX', 100);
    expect(await office.press('erp_purchase_order', 'erp_confirm_purchase_order', order.id, 'purchasing')).toMatchObject({ ok: true });

    const refused = await office.postBill(bill);
    expect(refused).toMatchObject(NOT_POSTED);
    expect(refused.message).toMatch(/Line 1: the unit of SCREW holds 200 on this line and 100 on PO-\d+\. Delete the line and enter it again\./);
    expect(await office.progress(added.id)).toMatchObject({ billed: 0 });
    // Entered now, it has what the order has. What the unit holds later changes nothing.
    const again = await office.withPaper(await office.draftPurchaseBill({ lines: [box] }));
    await office.unitHolds('SCREW', 'XBX', 250);
    expect(await office.postBill(again)).toMatchObject({ ok: true });
    expect(await office.progress(added.id)).toMatchObject({ billed: 100 });
  });

  it('is not posted either when its order was confirmed before with what the unit held then', async () => {
    const order = await office.bought({ lines: [{ item: 'SCREW', quantity: 2, unit: 'XBX', price: 40 }] });
    const bill = await office.withPaper(await office.draftPurchaseBill({ lines: [{ order_line: order.lines[0], quantity: 1, unit: 'XBX' }] }));
    expect(await office.press('erp_purchase_order', 'erp_reopen_purchase_order', order.id, 'purchasing')).toMatchObject({ ok: true });
    await office.unitHolds('SCREW', 'XBX', 100);
    // Only a line that got another unit takes what a unit holds now, also when it is changed back (rule 26).
    for (const values of [{ unit: 'H87' }, { unit: 'XBX', price: 40 }]) expect(await office.call('purchasing', 'PATCH', `/data/erp_purchase_order_line/${order.lines[0]}`, values)).toMatchObject({ ok: true });
    expect(await office.press('erp_purchase_order', 'erp_confirm_purchase_order', order.id, 'purchasing')).toMatchObject({ ok: true });
    const refused = await office.postBill(bill);
    expect(refused).toMatchObject(NOT_POSTED);
    expect(refused.message).toMatch(/holds 200 on this line and 100 on PO-/);
  });

  it('is not posted either for a movement that was posted with another number after the line was saved', async () => {
    const receipt = await office.draft({ type: 'receipt', to: 'MAIN', reason: 'purchase', supplier: office.idOf('MILL'), lines: [{ item: 'SCREW', quantity: 2, unit: 'XBX' }] });
    const [{ id: moved }] = await office.rows('erp_stock_movement_line', { stock_movement: receipt.id });
    const bill = await office.withPaper(await office.draftPurchaseBill({ lines: [{ movement_line: moved, quantity: 1, unit: 'XBX', price: 40 }] }));
    await office.unitHolds('SCREW', 'XBX', 100);
    expect(await office.post(receipt.id)).toMatchObject({ ok: true });
    const refused = await office.postBill(bill);
    expect(refused).toMatchObject(NOT_POSTED);
    expect(refused.message).toMatch(/holds 200 on this line and 100 on SM-/);
    expect(await office.progress(moved, 'erp_stock_movement_line')).toMatchObject({ billed: 0, to_bill: 200 });
  });

  it('is not posted when a unit that neither the order nor the item has as its own holds something else by now (rule 51)', async () => {
    const order = await office.bought({ lines: [{ item: 'SCREW', quantity: 400, price: 0.4 }] });
    const bill = await office.withPaper(await office.draftPurchaseBill({ lines: [{ order_line: order.lines[0], quantity: 1, unit: 'XBX', price: 40 }] }));
    await office.unitHolds('SCREW', 'XBX', 100);
    const refused = await office.postBill(bill);
    expect(refused).toMatchObject(NOT_POSTED);
    expect(refused.message).toContain('Line 1: the unit of SCREW held 200 when the line was saved and holds 100 now.');
    expect(await office.progress(order.lines[0])).toMatchObject({ billed: 0 });
    // Saved anew, the line keeps the price of the paper and bills what the unit holds now.
    const [line] = await office.billLines(bill);
    expect(await office.editBillLine(line.id, { quantity: 1, unit: 'XBX' })).toMatchObject({ ok: true });
    expect(await office.lines(bill)).toEqual([[1, 'XBX', 40, 40]]);
    await office.posted(bill);
    expect(await office.progress(order.lines[0])).toMatchObject({ billed: 100 });
  });

  it('a line that was added to a reopened order gives a bill no price, also after the order was closed (rule 51)', async () => {
    const order = await office.bought({ lines: [{ item: 'DESK', quantity: 1, price: 100 }] });
    expect(await office.press('erp_purchase_order', 'erp_reopen_purchase_order', order.id, 'purchasing')).toMatchObject({ ok: true });
    const added = await office.create('purchasing', 'erp_purchase_order_line', { purchase_order: order.id, item: office.idOf('SCREW'), warehouse: office.idOf('MAIN'), quantity: 100, price: 1 });
    expect(await office.press('erp_purchase_order', 'erp_close_purchase_order', order.id, 'purchasing')).toMatchObject({ ok: true });
    const bill = await office.draftPurchaseBill({ lines: [{ order_line: added.id, quantity: 100 }, { order_line: order.lines[0], quantity: 1 }] });
    expect((await office.rows('erp_purchase_bill_line', { purchase_bill: bill.id })).sort((a, b) => a.line_number - b.line_number).map(({ price }) => price ?? null)).toEqual([null, 100]);
    expect((await office.postBill(bill)).message).toContain('Line 1: enter a price.');
  });

  it('a price in another unit is dearer only when it is above the exact price of the order and above what Bill gives', async () => {
    const bill = async (line: string, price: number, discount = 0) => office.postBill(await office.withPaper(await office.draftPurchaseBill({ lines: [{ order_line: line, quantity: 1, unit: UNITS.litre, price, discount }] })));
    const ordered = async (values: { unit: string; price: number; discount?: number }) => (await office.bought({ lines: [{ item: 'OIL', quantity: 10, ...values }] })).lines[0];
    // 2.00 ÷ 3.78541 is 0.5283444 a litre, and Bill gives 0.52834. 0.55615 less 5 % is 0.5283425, and 0.55616 less 5 % is 0.528352.
    const gallons = await ordered({ unit: UNITS.usGallon, price: 2 });
    expect(await bill(gallons, 0.55615, 5)).toMatchObject({ ok: true });
    expect(await bill(gallons, 0.52834)).toMatchObject({ ok: true });
    expect(await bill(gallons, 0.55616, 5)).toMatchObject(NEEDS_ACCEPTANCE);
    expect(await bill(gallons, 0.52835)).toMatchObject(NEEDS_ACCEPTANCE);
    // 123.34613 ÷ 1.0005 is 123.2844878 a litre, and Bill gives 123.28449, which is above it by its rounding only.
    const cans = await ordered({ unit: UNITS.can, price: 123.34613 });
    expect(await bill(cans, 123.28449)).toMatchObject({ ok: true });
    expect(await bill(cans, 123.2845)).toMatchObject(NEEDS_ACCEPTANCE);
    // 2.00 less 10 % is 0.4755099 a litre, and what Bill gives less 10 % is 0.475506.
    const cheaper = await ordered({ unit: UNITS.usGallon, price: 2, discount: 10 });
    // 0.5005 less 5 % is 0.475475. A new line without a discount takes the 10 % of the order: 0.52834 is what Bill gives, and 0.52835 less 10 % is 0.475515.
    expect(await bill(cheaper, 0.5005, 5)).toMatchObject({ ok: true });
    expect(await bill(cheaper, 0.52834)).toMatchObject({ ok: true });
    expect(await bill(cheaper, 0.52835)).toMatchObject(NEEDS_ACCEPTANCE);
  });

  it('a refused price is shown with as many decimals as tell it from that of the order', async () => {
    const order = await office.bought({ lines: [{ item: 'OIL', quantity: 10, unit: UNITS.usGallon, price: 2 }] });
    const said = async (price: number, discount: number) =>
      (await office.postBill(await office.withPaper(await office.draftPurchaseBill({ lines: [{ order_line: order.lines[0], quantity: 1, unit: UNITS.litre, price, discount }] })))).message;
    // 0.53036 less 0.38 % is 0.528344632, and Bill gives 0.52834. In five decimals they are the same.
    expect(await said(0.53036, 0.38)).toContain('0.528345 for OIL is more than the 0.52834 it was ordered at');
    expect(await said(0.6, 0)).toContain('0.6 for OIL is more than the 0.52834 it was ordered at');
    expect(await said(10, 0)).toContain('10 for OIL is more than the 0.52834 it was ordered at');
  });

  describe('What is brought over from a spreadsheet', () => {
    const COLUMNS = 'Supplier,Their Bill Number,Kind,Bill Date,Due Date,Currency,Opening Amount,Note';
    const load = async (csv: string, matchFields?: string[]) => {
      const answer = await office.call('accounts', 'POST', '/data/erp_purchase_bill/import', { format: 'csv', csv, mappingName: 'erp_purchase_bill_spreadsheet', ...(matchFields ? { matchFields } : {}) });
      expect(answer).toMatchObject({ ok: true });
      const { created, updated, results } = answer.data;
      return { created, updated, refused: results.filter((row: any) => !row.ok).map(({ row, code, error }: any) => [row, `${code}: ${error}`]) };
    };

    it.each(['erp_money_suppliers.md', 'erp_money_suppliers.zh-Hans.md'])('is the template of %s, corrected and then posted from the list', async (name) => {
      const page = readFileSync(new URL(`../../../src/docs/${name}`, import.meta.url), 'utf8');
      const csv = page.match(/```csv\n([^`]*)```/)![1].replaceAll('S-1', 'MILL');
      expect(await load(csv)).toEqual({ created: 3, updated: 0, refused: [] });
      expect(await load(csv.replace('1250.50', '1200'))).toMatchObject({ created: 0, refused: [] });
      const bills = await office.rows('erp_purchase_bill');
      expect(bills.map(({ status, kind, supplier_bill_number, due_date, total }) => [supplier_bill_number, status, kind, due_date && String(due_date).slice(0, 10), Number(total)]).sort()).toEqual([
        ['OA-87204', 'draft', 'opening', '2026-11-20', 318.4], ['OA-87311', 'draft', 'opening', '2026-12-15', 1200], ['OA-C-12', 'draft', 'opening', null, -75],
      ]);
      const answer = await office.pressTicked('erp_purchase_bill', 'erp_post_purchase_bill', bills.map(({ id }) => id), 'accountsManager');
      expect(answer.data).toMatchObject({ failed: [] });
      expect(await office.owed()).toBe(1443.4);
      // What is posted stays as it is.
      expect((await load(csv)).refused).toHaveLength(3);
      expect(await office.owed()).toBe(1443.4);
    });

    it('refuses a row without a number, of another kind, or with too many decimals, and takes the others', async () => {
      const rows = [',Opening,2026-12-01,,USD,640,', 'N-1,Bill,2026-12-01,,USD,640,', 'N-2,Credit,2026-12-01,,USD,640,', 'N-4,Opening,2026-12-01,,USD,640.505,', 'N-5,Opening,2026-12-01,,USD,640,'];
      const { created, refused } = await load([COLUMNS, ...rows.map((row) => `MILL,${row}`)].join('\n'));
      expect(created).toBe(1);
      const onlyOpenings = expect.stringContaining('Only opening bills are imported');
      expect(refused).toEqual([[1, expect.stringContaining('Their Bill Number')], [2, onlyOpenings], [3, onlyOpenings], [4, expect.stringContaining('640.505 has more than the 2 decimals of USD.')]]);
      expect((await office.rows('erp_purchase_bill')).map(({ supplier_bill_number }) => supplier_bill_number)).toEqual(['N-5']);
    });

    it('EX-03-182 what an import of open bills may touch', async () => {
      const row = (code: string, amount: number, date = day(-30)) => `${code},Opening,${date},,USD,${amount},`;
      await office.draftPurchaseBill({ kind: 'opening', opening_amount: 100, supplier_bill_number: 'INV-1' }, 'accountsManager');
      const { id } = await office.draftPurchaseBill({ supplier_bill_number: 'INV-7', lines: [{ price: 77 }] });
      await office.draftPurchaseBill({ with: 'PAINTCO', supplier_bill_number: 'INV-8', lines: [{ price: 88 }] });
      const [ordinary] = await office.rows('erp_purchase_bill', { id });
      const rows = [row('MILL,inv-1', 120), row('MILL,INV-7', 50), row('MILL,INV-8', 60), row('MILL,INV-9', 70), row('MILL,INV-9', 80), row('PAINTCO,INV-9', 55), row('MILL,INV-10', 90, '')];
      const answer = await load([COLUMNS, ...rows].join('\n'));
      // The platform refuses both rows with one number, because nobody knows which of them is right.
      const twice = expect.stringMatching(/^DUPLICATE_MATCH_KEY: Rows 4, 5 of this import have the same match key/);
      expect(answer).toEqual({
        created: 2, updated: 1, refused: [[2, expect.stringContaining('OPENING_NUMBER_ON_DRAFT: Mill has INV-7 on a draft that is not an opening bill.')], [4, twice], [5, twice], [7, expect.stringContaining('OPENING_DATE_MISSING: The row has no bill date.')]],
      });
      expect((await office.rows('erp_purchase_bill', { kind: 'opening' })).map(({ supplier_bill_number, total }) => [supplier_bill_number, Number(total)]).sort()).toEqual([['INV-1', 120], ['INV-8', 60], ['INV-9', 55]]);
      expect((await office.rows('erp_purchase_bill', { id }))[0]).toEqual(ordinary);

      const reference = await office.draftSalesBill({ reference: 'PO-5', lines: [{ price: 5 }] });
      const customers = await office.call('accounts', 'POST', '/data/erp_sales_bill/import', {
        format: 'csv', csv: `Customer,Reference,Kind,Bill Date,Due Date,Currency,Opening Amount,Note\n${row('NORTH,PO-5', 40)}`, mappingName: 'erp_sales_bill_spreadsheet',
      });
      expect(customers.data).toMatchObject({ created: 1, updated: 0 });
      expect((await office.rows('erp_sales_bill', { reference: 'PO-5' })).map(({ id, kind, total }) => [id === reference.id, kind, Number(total)]).sort()).toEqual([[false, 'opening', 40], [true, 'bill', 5]]);
    });

    describe('for a program that names its own fields to find a draft', () => {
      const opening = { kind: 'opening', opening_amount: 200, bill_date: day(-3) };
      const row = `${COLUMNS}\nMILL,INV-40,Opening,${day(-30)},,USD,50,`;
      it.each([
        ['an ordinary draft', ['supplier', 'supplier_bill_number'], { supplier_bill_number: 'INV-40', lines: [{ price: 77 }] }],
        ['the opening draft of another supplier', ['supplier_bill_number'], { ...opening, with: 'PAINTCO', supplier_bill_number: 'INV-40' }],
        ['the opening draft with another number', ['supplier', 'kind'], { ...opening, supplier_bill_number: 'INV-41' }],
      ])('leaves %s', async (_, fields, draft) => {
        await office.draftPurchaseBill(draft, 'accountsManager');
        const before = await office.rows('erp_purchase_bill');
        expect(await load(row, fields)).toEqual({ created: 0, updated: 0, refused: [[1, expect.stringContaining('NOT_THE_OPENING_BILL: ')]] });
        expect(await office.rows('erp_purchase_bill')).toEqual(before);
      });
      it('changes the one with the number', async () => {
        const { id } = await office.draftPurchaseBill({ ...opening, supplier_bill_number: 'INV-40' }, 'accountsManager');
        expect(await load(row, ['supplier', 'supplier_bill_number'])).toEqual({ created: 0, updated: 1, refused: [] });
        expect((await office.rows('erp_purchase_bill')).map((bill) => [bill.id, Number(bill.total)])).toEqual([[id, 50]]);
      });
    });

    it('changes no opening draft without a date, and none when two have the number', async () => {
      const file = (...rows: string[]) => load([COLUMNS, ...rows.map((row) => `MILL,${row}`)].join('\n'));
      expect(await file('inv-779,Opening,2026-12-01,,USD,50,')).toEqual({ created: 1, updated: 0, refused: [] });
      expect((await file('INV-779,Opening,,,USD,70,')).refused).toEqual([[1, expect.stringContaining('The row has no bill date.')]]);
      await office.draftPurchaseBill({ kind: 'opening', opening_amount: 60, supplier_bill_number: ' Inv-779' }, 'accountsManager');
      expect((await file('INV-779,Opening,2026-12-01,,USD,70,')).refused).toEqual([[1, expect.stringContaining('matches more than one record')]]);
      expect((await office.rows('erp_purchase_bill')).map(({ supplier_bill_number, total }) => [supplier_bill_number, Number(total)]).sort()).toEqual([['INV-779', 50], ['INV-779', 60]]);
    });
  });
});
