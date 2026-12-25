import { readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../../fixtures/stock-company';
import { openBilling, type Billing } from './acts';

/** What docs/stages/03/design.md says of bills to customers beside its examples: what is refused and why, and that whatever is refused writes nothing. */
describe('Bills to customers, refused and allowed', () => {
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

  /** An order of DESK of which so many were delivered. */
  const sold = async (quantity = 5, others: Record<string, unknown> = {}, on?: string) => {
    const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 10, price: 180 }], ...others });
    if (quantity) await office.delivered(order.lines[0], quantity, { ...(on ? { date: on } : {}), with: String(others.with ?? 'NORTH') });
    return order;
  };
  /** What a movement brought to a customer without an order. */
  const given = async (customer = 'NORTH', quantity = 3, date?: string) => {
    const on = date ? { date } : {};
    await office.receive('MAIN', [{ item: 'DESK', quantity }], on);
    return office.issue('MAIN', [{ item: 'DESK', quantity }], { customer: office.idOf(customer), ...on });
  };
  /** Enters the price of the one line. */
  const at = async (price: number, [draft]: { id: string }[]) => {
    const [line] = await office.billLines(draft);
    expect(await office.editBillLine(line.id, { price })).toMatchObject({ ok: true });
    return draft;
  };
  /** Posting is refused for this reason, and leaves a draft that nobody owes. */
  const refused = async (bill: { id: string }, reason: string | RegExp, by: 'accounts' | 'accountsManager' = 'accounts') => {
    const before = await office.rows('erp_receivable');
    const answer = await office.postBill(bill, by);
    expect(answer).toMatchObject({ status: 409, code: 'BILL_NOT_POSTED' });
    if (typeof reason === 'string') expect(answer.message).toContain(reason);
    else expect(answer.message).toMatch(reason);
    expect((await office.head(bill)).status).toBe('draft');
    expect(await office.rows('erp_receivable')).toEqual(before);
  };

  describe('Post', () => {
    it('names every line that is wrong, and why', async () => {
      const [order, south, draft] = [await sold(), await sold(2, { with: 'SOUTH' }), await office.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 1, price: 180 }] })];
      const goods = await given('SOUTH');
      const { id: closed } = await office.create('accountsManager', 'erp_bill_category', { name: 'Old', active: false });
      const freight = office.idOf('Freight');
      const wrong = [
        [{ category: null, price: 5 }, /choose a category/],
        [{ price: undefined }, /enter a price/],
        [{ category: closed, price: 5 }, /the category is inactive/],
        [{ order_line: south.lines[0], quantity: 1 }, /SO-\d+ is an order of South, and SB-\d+ is for North/],
        [{ movement_line: goods.lines[0], quantity: 1, price: 5 }, /SM-\d+ is of South, and SB-\d+ is for North/],
        [{ order_line: draft.lines[0], quantity: 1 }, /SO-\d+ has not been confirmed yet/],
        [{ order_line: order.lines[0], quantity: 1, category: freight }, /it names goods and a category/],
      ] as const;
      // A refusal names a few lines and says how many more there are, so they come by twos after a line that is right.
      for (let i = 0; i < wrong.length; i += 2) {
        const some = wrong.slice(i, i + 2);
        const bill = await office.draftSalesBill({ lines: [{ price: 5 }, ...some.map(([line]) => line)] });
        for (const [n, [, why]] of some.entries()) await refused(bill, new RegExp(`Line ${n + 2}: ${why.source}`));
      }
    });

    it('waits for an order that is being changed, and refuses one in another currency', async () => {
      const order = await sold();
      const [draft] = await office.made(office.bill(order));
      await office.did('sales', 'reopen', order);
      await refused(draft, `${order.number} is being changed`);
      await office.did('sales', 'confirm', order);
      await office.exchange('EUR', 0.9, day(-9));
      const inEuro = await office.draftSalesBill({ currency: 'EUR', lines: [{ order_line: order.lines[0], quantity: 1 }] });
      await refused(inEuro, `${order.number} is in USD, and ${(await office.head(inEuro)).bill_number} is in EUR`);
      await office.posted(draft);
    });

    it('has a tax rate that is inactive only where it had it already, or where the order says so', async () => {
      const [old, now] = [await office.rate(20), await office.rate(5)];
      const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 2, price: 100, tax: old }] });
      await office.delivered(order.lines[0], 2);
      const before = await office.draftSalesBill({ lines: [{ price: 50, tax: old }] });
      expect(await office.call('accountsManager', 'PATCH', `/data/erp_tax_rate/${office.idOf(old)}`, { active: false })).toMatchObject({ ok: true });

      const [bill] = await office.made(office.bill(order));
      expect(await office.sums(bill)).toEqual([200, 40, 240]);
      const freight = { category: office.idOf('Freight'), quantity: 1, price: 10 };
      expect(await office.addBillLine(bill, { ...freight, tax_rate: office.idOf(old) })).toMatchObject({ ok: false, message: `${old} is inactive. Choose another tax rate.` });
      expect(await office.addBillLine(bill, { ...freight, tax_rate: office.idOf(now) })).toMatchObject({ ok: true });
      await office.posted(bill);
      expect(await office.sums(bill)).toEqual([210, 40.5, 250.5]);

      const [line] = await office.billLines(before);
      expect(await office.editBillLine(line.id, { price: 60 })).toMatchObject({ ok: true });
      expect(await office.sums(before)).toEqual([60, 12, 72]);
    });
    it('says which exchange rate is missing, and makes no draft', async () => {
      const order = await sold(5, { currency: 'CHF' });
      expect(await office.bill(order)).toMatchObject({ status: 409, code: 'EXCHANGE_RATE_MISSING', message: `There is no exchange rate for CHF on ${day()}. Ask the accounts manager to enter one.` });
      expect(await office.rows('erp_sales_bill')).toEqual([]);
      await office.exchange('CHF', 0.8, day());
      expect(await office.sums(await office.billed(order))).toEqual([900, 0, 900]);
    });

    it('takes an order that was closed with a part delivered', async () => {
      const order = await sold(4);
      await office.did('sales', 'close', order);
      expect(await office.sums(await office.billed(order))).toEqual([720, 0, 720]);
    });

    describe('rule 32: an order that was reopened, changed and closed without a new Confirm', () => {
      /** 10 boxes of 200 screws at 40.00, all delivered, and changed like this since. */
      const changed = async (values: Record<string, unknown>, confirmed: { discount?: number; tax?: string } = {}) => {
        const order = await office.ordered({ lines: [{ item: 'SCREW', quantity: 10, unit: 'XBX', price: 40, ...confirmed }] });
        await office.receive('MAIN', [{ item: 'SCREW', quantity: 2000 }]);
        expect(await office.tried('sales', { with: 'NORTH', lines: [{ for: order.lines[0], quantity: 10, unit: 'XBX' }] })).toMatchObject({ ok: true });
        await office.did('sales', 'reopen', order);
        await office.editOrderLine('sales', order.lines[0], values);
        await office.did('sales', 'close', order);
        return order;
      };

      it('is billed for the quantity that was confirmed', async () => {
        const order = await changed({ quantity: 12 });
        const bill = await office.billed(order);
        expect(await office.lines(bill)).toEqual([[10, 'XBX', 40, 400]]);
        expect(await office.progress(order.lines[0])).toEqual({ billed: 2000, to_bill: 0 });
      });

      it('is billed in the unit and at the price that were confirmed', async () => {
        const order = await changed({ quantity: 2000, unit: 'H87', price: 0.25 });
        const bill = await office.billed(order);
        expect(await office.lines(bill)).toEqual([[10, 'XBX', 40, 400]]);
        expect(await office.progress(order.lines[0])).toEqual({ billed: 2000, to_bill: 0 });
      });

      it('is billed with the discount and the tax rate that were confirmed, and that rate keeps its percentage', async () => {
        const [confirmed, typed] = [await office.rate(20), await office.rate(5)];
        const order = await changed({ price: 50, discount: 10, tax_rate: office.idOf(typed) }, { discount: 25, tax: confirmed });
        expect(await office.call('accountsManager', 'PATCH', `/data/erp_tax_rate/${office.idOf(confirmed)}`, { percentage: 21 })).toMatchObject({ status: 409 });
        expect(await office.sums(await office.billed(order))).toEqual([300, 60, 360]);
      });

      it('has the confirmed price on a line that a person writes, for the unit of that line, which is the base unit when it names none', async () => {
        const order = await changed({ quantity: 2000, unit: 'H87', price: 0.25 });
        const bill = await office.draftSalesBill({ lines: [{ order_line: order.lines[0], quantity: 5, unit: 'XBX' }, { order_line: order.lines[0], quantity: 1000 }] });
        expect(await office.lines(bill)).toEqual([[5, 'XBX', 40, 200], [1000, 'H87', 0.2, 200]]);
        await office.posted(bill);
        expect(await office.progress(order.lines[0])).toEqual({ billed: 2000, to_bill: 0 });
      });

      it('keeps its drafts, until the other price is confirmed', async () => {
        const order = await office.ordered({ lines: [{ item: 'SCREW', quantity: 10, unit: 'XBX', price: 40 }] });
        await office.receive('MAIN', [{ item: 'SCREW', quantity: 2000 }]);
        expect(await office.tried('sales', { with: 'NORTH', lines: [{ for: order.lines[0], quantity: 10, unit: 'XBX' }] })).toMatchObject({ ok: true });
        const [first] = await office.made(office.bill(order));
        await office.did('sales', 'reopen', order);
        await office.editOrderLine('sales', order.lines[0], { price: 50 });
        await office.did('sales', 'confirm', order);
        await refused(first, /Line 1: the price, the discount or the tax rate of SCREW has changed/);
        await office.did('sales', 'reopen', order);
        await office.editOrderLine('sales', order.lines[0], { price: 40 });
        await office.did('sales', 'close', order);
        // The last Confirm has 50.00.
        await refused(first, /Line 1: the price, the discount or the tax rate of SCREW has changed/);
        expect(await office.call('accounts', 'DELETE', `/data/erp_sales_bill/${first.id}`)).toMatchObject({ ok: true });
        expect(await office.lines(await office.billed(order))).toEqual([[10, 'XBX', 50, 500]]);
      });

      it('and is not confirmed with a tax rate that was entered before its bill, or one line would be billed at two rates', async () => {
        const ten = await office.rate(10);
        const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 10, price: 40 }] });
        await office.delivered(order.lines[0], 5);
        await office.did('sales', 'reopen', order);
        await office.editOrderLine('sales', order.lines[0], { tax_rate: office.idOf(ten) });
        await office.did('sales', 'close', order);
        expect(await office.sums(await office.billed(order))).toEqual([200, 0, 200]);
        await office.did('sales', 'reopen', order);
        const answer = await office.press('erp_sales_order', 'erp_confirm_sales_order', order.id, 'sales');
        expect(answer).toMatchObject({ status: 409, code: 'LINE_KEEPS_TAX_RATE' });
        await office.editOrderLine('sales', order.lines[0], { tax_rate: null });
        await office.did('sales', 'confirm', order);
        await office.delivered(order.lines[0], 5);
        expect(await office.sums(await office.billed(order))).toEqual([200, 0, 200]);
      });

      it('and a draft from before goes on fitting it', async () => {
        const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 2, price: 180 }] });
        await office.delivered(order.lines[0], 2);
        const [draft] = await office.made(office.bill(order));
        await office.did('sales', 'reopen', order);
        await office.editOrderLine('sales', order.lines[0], { price: 190, discount: 5 });
        await office.did('sales', 'close', order);
        expect(await office.sums(await office.posted(draft))).toEqual([360, 0, 360]);
      });

      it('is billed for what the line says where nothing was kept, because it was confirmed before there were bills', async () => {
        const order = await sold(4);
        const engine = office.stack.kernel.getService<any>('objectql');
        await engine.update('erp_sales_order_line', { id: order.lines[0], confirmed_quantity: null, confirmed_unit: null, confirmed_price: null, confirmed_discount: null }, { context: { isSystem: true } });
        expect(await office.sums(await office.billed(order))).toEqual([720, 0, 720]);
      });
    });

    it('refuses goods whose movement was reversed after the draft was made', async () => {
      const movement = await given();
      const [draft] = await office.made(office.billGoods(movement));
      expect(await office.press('erp_stock_movement', 'erp_reverse_movement', movement.id, 'manager')).toMatchObject({ ok: true });
      await refused(draft, /Line 1: SM-\d+ is not a posted sale or purchase/);
    });

    it('refuses a total below zero, and a bill without lines', async () => {
      const bill = await office.draftSalesBill({ lines: [{ quantity: -1, price: 5 }] });
      await refused(bill, 'never below zero');
      const nothing = await office.draftSalesBill({});
      expect(await office.postBill(nothing)).toMatchObject({ ok: false, code: 'NO_LINES' });
    });

    it('is not for a day that has not come, and not without a rate of its currency', async () => {
      const bill = await office.draftSalesBill({ lines: [{ price: 5 }], bill_date: day(1) });
      expect(await office.postBill(bill)).toMatchObject({ ok: false, code: 'DATE_IN_FUTURE' });
      expect(await office.editBill(bill, { bill_date: day() })).toMatchObject({ ok: true });
      await office.posted(bill);
      expect(await office.postBill(bill)).toMatchObject({ status: 409, code: 'ALREADY_POSTED' });
      expect(await office.openItems()).toHaveLength(1);
    });

    it('of ticked bills posts each by itself, so one that is refused holds up no other', async () => {
      const [good, bad, opening] = [
        await office.draftSalesBill({ lines: [{ price: 5 }] }), await office.draftSalesBill({ lines: [{ quantity: -1, price: 5 }] }), await office.draftSalesBill({ kind: 'opening', opening_amount: 100 }),
      ];
      const ids = [good, bad, opening].map(({ id }) => id);
      const answer = await office.pressTicked('erp_sales_bill', 'erp_post_sales_bill', ids, 'accounts');
      expect(answer).toMatchObject({ ok: true, data: { succeeded: [good.id] } });
      expect(answer.data.failed).toEqual([
        { id: bad.id, message: 'Not posted. Open it and press Post there: it says what to correct.' },
        { id: opening.id, message: 'Only the accounts manager posts an opening item, or what was settled outside.' },
      ]);
      expect((await office.rows('erp_sales_bill')).map(({ id, status }) => [id, status]).sort()).toEqual([[good.id, 'posted'], [bad.id, 'draft'], [opening.id, 'draft']].sort());
      expect(await office.pressTicked('erp_sales_bill', 'erp_post_sales_bill', [good.id, opening.id], 'accountsManager')).toMatchObject({
        ok: true, data: { succeeded: [opening.id], failed: [{ id: good.id, message: 'Nothing to post: it is not a draft, or not any more.' }] },
      });
      expect(await office.owes()).toBe(105);
    });

    it('leaves a bill that nobody can change or delete', async () => {
      const bill = await office.posted(await office.draftSalesBill({ lines: [{ price: 5 }] }));
      const [line] = await office.billLines(bill);
      for (const answer of [
        await office.editBill(bill, { note: 'Later' }, 'accountsManager'), await office.editBillLine(line.id, { price: 6 }, 'accountsManager'),
        await office.addBillLine(bill, { category: office.idOf('Freight'), quantity: 1, price: 1 }, 'accountsManager'),
        await office.call('accountsManager', 'DELETE', `/data/erp_sales_bill/${bill.id}`), await office.call('accountsManager', 'DELETE', `/data/erp_sales_bill_line/${line.id}`),
      ]) expect(answer).toMatchObject({ ok: false, status: 409 });
      expect(await office.sums(bill)).toEqual([5, 0, 5]);
    });
  });

  describe('Bill', () => {
    it('leaves out what a draft holds and says so', async () => {
      const order = await sold();
      const [draft] = await office.made(office.bill(order));
      const again = await office.bill(order);
      expect(again).toMatchObject({ status: 409, code: 'NOTHING_TO_BILL' });
      expect(again.message).toContain((await office.head(draft)).bill_number);
      await office.delivered(order.lines[0], 2);
      const [more] = await office.made(office.bill(order.lines));
      expect(await office.lines(more)).toEqual([[2, 'H87', 180, 360]]);
    });

    it('makes one draft for each customer and currency, of lines that are ticked', async () => {
      const [north, south] = [await sold(1), await sold(2, { with: 'SOUTH' })];
      const drafts = await office.made(office.bill([...north.lines, ...south.lines]));
      expect(drafts).toHaveLength(2);
      const heads = await Promise.all(drafts.map(office.head));
      expect(heads.map(({ customer, total }) => [office.codeOf(customer), Number(total)]).sort()).toEqual([['NORTH', 180], ['SOUTH', 360]]);
    });
  });

  describe('Settled Outside', () => {
    it('is posted by the accounts manager only, with a note, and is not to bill any more', async () => {
      const order = await sold(4);
      expect(await office.settle(order.lines, '  ')).toMatchObject({ ok: false });
      expect(await office.settle(order.lines, 'Old system', 'accounts')).toMatchObject({ status: 403 });
      const [draft] = await office.made(office.settle(order.lines));
      expect(await office.head(draft)).toMatchObject({ kind: 'settled_outside', note: 'Billed in the old system.', due_date: null });
      expect(await office.postBill(draft)).toMatchObject({ status: 403, code: 'MONEY_FOR_MANAGER' });
      await office.posted(draft, 'accountsManager');
      expect(await office.progress(order.lines[0])).toEqual({ billed: 4, to_bill: 0 });
      expect(await office.openItems()).toEqual([]);
      expect(await office.bill(order)).toMatchObject({ code: 'NOTHING_TO_BILL' });
    });

    it('may carry another amount than the order, and zero for a gift', async () => {
      const order = await sold(4);
      const [draft] = await office.made(office.settle(order.lines, 'A gift'));
      const [line] = await office.billLines(draft);
      expect(await office.editBillLine(line.id, { price: 0 })).toMatchObject({ ok: true });
      await office.posted(draft, 'accountsManager');
      expect(await office.lines(draft)).toEqual([[4, 'H87', 0, 0]]);
    });

    it('holds goods only, and no more than was delivered', async () => {
      const order = await sold(4);
      const [draft] = await office.made(office.settle(order.lines));
      const [line] = await office.billLines(draft);
      expect(await office.editBillLine(line.id, { quantity: 5 })).toMatchObject({ ok: true });
      await refused(draft, '5 DESK are too many. 4 have been delivered', 'accountsManager');
      expect(await office.editBillLine(line.id, { quantity: 4 })).toMatchObject({ ok: true });
      expect(await office.addBillLine(draft, { category: office.idOf('Freight'), quantity: 1, price: 1 })).toMatchObject({ ok: true });
      await refused(draft, 'only goods are settled outside', 'accountsManager');
      expect(await office.editBill(draft, { note: null })).toMatchObject({ ok: true });
      await refused(draft, 'Write in the note', 'accountsManager');
    });

    it('takes goods that were sold without an order', async () => {
      const movement = await given();
      const answer = await office.pressTicked('erp_stock_movement_line', 'erp_settle_sold_lines', movement.lines, 'accountsManager', { note: 'Old system' });
      await office.posted(await at(150, await office.made(Promise.resolve(answer))), 'accountsManager');
      expect(await office.progress(movement.lines[0], 'erp_stock_movement_line')).toEqual({ billed: 3, to_bill: 0 });
    });
  });

  describe('Opening', () => {
    it('has an amount and no lines, and is posted by the accounts manager', async () => {
      const bill = await office.draftSalesBill({ kind: 'opening', opening_amount: 100, due_date: day(-20) });
      expect(await office.sums(bill)).toEqual([0, 0, 100]);
      expect(await office.postBill(bill)).toMatchObject({ status: 403, code: 'MONEY_FOR_MANAGER' });
      expect(await office.addBillLine(bill, { category: office.idOf('Freight'), quantity: 1, price: 1 })).toMatchObject({ ok: true });
      await refused(bill, 'no lines', 'accountsManager');
      const none = await office.draftSalesBill({ kind: 'opening', opening_amount: 0 });
      await refused(none, 'cannot be zero', 'accountsManager');
    });

    it('has the number of the old system', async () => {
      // The draft may wait for it, as one of a supplier does. Post asks for it.
      const { data } = await office.call('accountsManager', 'POST', '/data/erp_sales_bill', { customer: office.idOf('NORTH'), kind: 'opening', opening_amount: 100 });
      await refused(data, 'number', 'accountsManager');
      await office.editBill(data, { reference: 'INV-0931' }, 'accountsManager');
      expect(await office.postBill(data, 'accountsManager')).toMatchObject({ ok: true });
    });

    it('has no net amount, neither posted nor on its reversal', async () => {
      const bill = await office.posted(await office.draftSalesBill({ kind: 'opening', opening_amount: 100 }), 'accountsManager');
      expect(await office.sums(bill)).toEqual([0, 0, 100]);
      expect(await office.sums(await office.reversed(bill))).toEqual([0, 0, -100]);
    });

    it('has no more decimals than its currency', async () => {
      await office.exchange('JPY', 150, day(-9));
      await office.exchange('KWD', 0.3, day(-9));
      const enter = (opening_amount: number, currency: string) =>
        office.call('accountsManager', 'POST', '/data/erp_sales_bill', { customer: office.idOf('NORTH'), kind: 'opening', reference: 'INV-0931', currency, opening_amount });
      for (const amount of [10.504, 10.505, -10.504, 0.004])
        expect(await enter(amount, 'USD')).toMatchObject({ status: 400, message: `${amount} has more than the 2 decimals of USD.` });
      expect(await enter(100.4, 'JPY')).toMatchObject({ status: 400, message: '100.4 has decimals, and JPY has none.' });
      expect(await office.rows('erp_sales_bill')).toEqual([]);
      for (const [amount, currency] of [[0.29, 'USD'], [-1250.55, 'USD'], [100, 'JPY'], [1.005, 'KWD']] as const) expect(await enter(amount, currency)).toMatchObject({ ok: true });

      const [dollars] = await office.rows('erp_sales_bill', { currency: 'USD', opening_amount: 0.29 });
      expect(await office.editBill(dollars as { id: string }, { opening_amount: 0.291 })).toMatchObject({ status: 400, message: expect.stringContaining('decimals') });
      expect(await office.editBill(dollars as { id: string }, { currency: 'JPY' })).toMatchObject({ status: 400, message: expect.stringContaining('decimals') });
    });
  });

  describe('What is brought over from a spreadsheet', () => {
    const COLUMNS = 'Customer,Reference,Kind,Bill Date,Due Date,Currency,Opening Amount,Note';
    const load = async (csv: string) => {
      const answer = await office.call('accounts', 'POST', '/data/erp_sales_bill/import', { format: 'csv', csv, mappingName: 'erp_sales_bill_spreadsheet' });
      expect(answer).toMatchObject({ ok: true });
      const { created, updated, results } = answer.data;
      return { created, updated, refused: results.filter((row: any) => !row.ok).map((row: any) => [row.row, row.error]) };
    };

    it('is the template of the manual page, corrected and then posted from the list', async () => {
      const page = readFileSync(new URL('../../../src/docs/erp_money_billing.md', import.meta.url), 'utf8');
      const csv = page.match(/```csv\n([^`]*)```/)![1].replaceAll('P-1', 'NORTH');
      expect(await load(csv)).toEqual({ created: 3, updated: 0, refused: [] });
      expect(await load(csv.replace('1250.50', '1200'))).toMatchObject({ created: 0, refused: [] });
      const bills = await office.rows('erp_sales_bill');
      expect(bills.map(({ status, kind, reference, bill_date, due_date, total }) => [reference, status, kind, String(bill_date).slice(0, 10), due_date && String(due_date).slice(0, 10), Number(total)]).sort()).toEqual([
        ['CR-0088', 'draft', 'opening', '2026-12-01', null, -75], ['INV-0931', 'draft', 'opening', '2026-12-01', '2026-11-20', 640], ['INV-0947', 'draft', 'opening', '2026-12-01', '2026-12-15', 1200],
      ]);
      const answer = await office.pressTicked('erp_sales_bill', 'erp_post_sales_bill', bills.map(({ id }) => id), 'accountsManager');
      expect(answer.data).toMatchObject({ failed: [] });
      expect(await office.owes()).toBe(1765);
      // What is posted stays as it is.
      expect((await load(csv)).refused).toHaveLength(3);
      expect(await office.owes()).toBe(1765);
    });

    it('refuses a row without a reference, of another kind, or with too many decimals, and takes the others', async () => {
      const rows = [',Opening,2026-12-01,,USD,640,', 'INV-1,Bill,2026-12-01,,USD,640,', 'INV-2,Credit,2026-12-01,,USD,640,', 'INV-3,,2026-12-01,,USD,640,', 'INV-4,Opening,2026-12-01,,USD,640.505,', 'INV-5,Opening,2026-12-01,,USD,640,'];
      const { created, refused } = await load([COLUMNS, ...rows.map((row) => `NORTH,${row}`)].join('\n'));
      expect(created).toBe(1);
      const onlyOpenings = expect.stringContaining('Only opening bills are imported');
      expect(refused).toEqual([
        [1, expect.stringContaining('Reference')], [2, onlyOpenings], [3, onlyOpenings], [4, onlyOpenings], [5, expect.stringContaining('640.505 has more than the 2 decimals of USD.')],
      ]);
      expect((await office.rows('erp_sales_bill')).map(({ reference }) => reference)).toEqual(['INV-5']);
    });
  });

  describe('The due date', () => {
    const of = async (bill: { id: string }) => {
      const [item] = await office.rows('erp_receivable', { source_record: bill.id });
      return [(await office.head(bill)).due_date, item.due_date].map((date) => String(date).slice(0, 10));
    };
    const change = (bill: { id: string }, due_date: string, by: 'accounts' | 'sales' = 'accounts') => office.press('erp_sales_bill', 'erp_change_sales_bill_due_date', bill.id, by, { due_date });

    it('of a posted bill changes on the bill and on what is open, and nothing else does', async () => {
      const bill = await office.draftSalesBill({ lines: [{ price: 5 }], bill_date: day(-3) });
      expect(await change(bill, day(5))).toMatchObject({ status: 409, code: 'NOT_POSTED' });
      await office.posted(bill);
      const { due_date: _, updated_at: _at, updated_by: _by, ...before } = await office.head(bill);
      expect(await change(bill, day(5), 'sales')).toMatchObject({ status: 403 });
      expect(await change(bill, day(-4))).toMatchObject({ ok: false, code: 'DUE_BEFORE_BILL' });
      expect(await change(bill, day(5))).toMatchObject({ ok: true });
      expect(await of(bill)).toEqual([day(5), day(5)]);
      expect(await office.head(bill)).toMatchObject(before);
    });

    it('of an opening item may lie before its date', async () => {
      const bill = await office.posted(await office.draftSalesBill({ kind: 'opening', opening_amount: 100, due_date: day(-20) }), 'accountsManager');
      expect(await change(bill, day(-30))).toMatchObject({ ok: true });
      expect(await of(bill)).toEqual([day(-30), day(-30)]);
    });

    it('is not on what the customer does not owe, or not any more', async () => {
      const below = await office.posted(await office.draftSalesBill({ kind: 'opening', opening_amount: -100 }), 'accountsManager');
      expect(await change(below, day(5))).toMatchObject({ status: 409, code: 'NO_DUE_DATE' });
      const bill = await office.posted(await office.draftSalesBill({ lines: [{ price: 5 }] }));
      await office.reversed(bill);
      expect(await change(bill, day(5))).toMatchObject({ status: 409, code: 'ALREADY_REVERSED' });
    });
  });

  describe('Reverse', () => {
    it('is dated from the day of the bill to today', async () => {
      const bill = await office.posted(await office.draftSalesBill({ lines: [{ price: 5 }], bill_date: day(-3) }));
      expect(await office.reverseBill(bill, day(-4))).toMatchObject({ ok: false, code: 'REVERSED_TOO_EARLY' });
      expect(await office.reverseBill(bill, day(1))).toMatchObject({ ok: false, code: 'DATE_IN_FUTURE' });
      const reversal = await office.reversed(bill, day(-3));
      expect(await office.head(reversal)).toMatchObject({ status: 'reversal', reverses: bill.id, kind: 'bill' });
      expect((await office.rows('erp_receivable_entry')).map(({ entry_date }) => String(entry_date).slice(0, 10))).toEqual(Array(4).fill(day(-3)));
      expect(await office.owes()).toBe(0);
    });

    it('is once, not of a draft and not of a reversal, and by the accounts manager', async () => {
      const bill = await office.draftSalesBill({ lines: [{ price: 5 }] });
      expect(await office.reverseBill(bill)).toMatchObject({ status: 409, code: 'NOT_POSTED' });
      await office.posted(bill);
      expect(await office.reverseBill(bill, undefined, 'accounts')).toMatchObject({ status: 403 });
      const reversal = await office.reversed(bill);
      expect(await office.reverseBill(bill)).toMatchObject({ status: 409, code: 'ALREADY_REVERSED' });
      expect(await office.reverseBill(reversal)).toMatchObject({ status: 409, code: 'IS_A_REVERSAL' });
    });

    it('waits for an order that is being changed', async () => {
      const order = await sold();
      const bill = await office.billed(order);
      await office.did('sales', 'reopen', order);
      const answer = await office.reverseBill(bill);
      expect(answer).toMatchObject({ status: 409, code: 'BILL_NOT_REVERSED' });
      expect(answer.message).toContain(`${order.number} is being changed`);
      await office.did('sales', 'confirm', order);
      await office.reversed(bill);
      expect(await office.progress(order.lines[0])).toEqual({ billed: 0, to_bill: 5 });
    });

    describe('rule 59: has the opposite company amounts', () => {
      /** EUR 133.33 on two lines, posted at 0.80, whose company amounts are rounded each by itself. */
      const posted = async () => {
        await office.exchange('EUR', 0.7, day(-20));
        const { id: rate } = await office.exchange('EUR', 0.8, day(-10));
        const bill = await office.posted(await office.draftSalesBill({ currency: 'EUR', bill_date: day(-5), lines: [{ quantity: 1, price: 100 }, { quantity: 1, price: 33.33 }] }));
        expect(await inCompanyCurrency(bill)).toEqual([166.66, 125, 41.66]);
        return { bill, rate };
      };
      const inCompanyCurrency = async (bill: { id: string }) => [await office.head(bill), ...(await office.billLines(bill))].map(({ company_amount }) => Number(company_amount));

      it('when a rate was entered since for a day before the bill', async () => {
        const { bill } = await posted();
        await office.exchange('EUR', 0.9, day(-6));
        const reversal = await office.reversed(bill);
        expect(await inCompanyCurrency(reversal)).toEqual([-166.66, -125, -41.66]);
        expect(Number((await office.head(reversal)).exchange_rate)).toBe(0.8);
        expect(await inCompanyCurrency(bill)).toEqual([166.66, 125, 41.66]);
      });

      it('when the rate itself was changed, only once it is there again', async () => {
        const { bill, rate } = await posted();
        const change = (value: number) => office.call('accountsManager', 'PATCH', `/data/sys_exchange_rate/${rate}`, { rate: value });
        expect(await change(0.9)).toMatchObject({ ok: true });
        const before = await office.rows('erp_receivable_entry');
        const answer = await office.reverseBill(bill);
        expect(answer).toMatchObject({ status: 409, code: 'BILL_NOT_REVERSED' });
        expect(answer.message).toContain(`the exchange rate 0.8, which EUR had on ${day(-5)}`);
        expect((await office.head(bill)).status).toBe('posted');
        expect(await office.rows('erp_receivable_entry')).toEqual(before);

        expect(await change(0.8)).toMatchObject({ ok: true });
        expect(await inCompanyCurrency(await office.reversed(bill))).toEqual([-166.66, -125, -41.66]);
      });
    });

    it('of what was settled outside gives the goods back to bill', async () => {
      const order = await sold(4);
      const draft = await office.posted((await office.made(office.settle(order.lines)))[0], 'accountsManager');
      await office.reversed(draft);
      expect(await office.progress(order.lines[0])).toEqual({ billed: 0, to_bill: 4 });
      expect(await office.sums(await office.billed(order))).toEqual([720, 0, 720]);
    });
  });

  describe('What stands behind a bill', () => {
    it('is billed as far as the order goes when it was confirmed last', async () => {
      const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 5, price: 180 }] });
      const billed = async () => (await office.rows('erp_sales_order', { id: order.id }))[0].billed;
      const orders = async (quantity: number) => {
        await office.did('sales', 'reopen', order);
        await office.editOrderLine('sales', order.lines[0], { quantity });
        await office.did('sales', 'confirm', order);
      };
      expect(await billed()).toBe('nothing');
      await office.delivered(order.lines[0], 5);
      await office.billed(order);
      expect(await billed()).toBe('all');
      await orders(10);
      expect(await billed()).toBe('partly');
      await office.delivered(order.lines[0], 5);
      expect(await billed()).toBe('partly');
      await office.billed(order);
      expect(await billed()).toBe('all');
      await orders(12);
      expect(await billed()).toBe('partly');
      await orders(10);
      expect(await billed()).toBe('all');
    });

    it('rule 31: an order line that a bill names is not deleted, whatever the state of the bill', async () => {
      const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 10, price: 180 }, { item: 'DESK', quantity: 1, price: 180 }] });
      await office.delivered(order.lines[0], 1);
      const [draft] = await office.made(office.bill(order));
      const { bill_number } = await office.head(draft);
      // A delivery names the line as well, so the bill is what is named only on a line that nothing was delivered of.
      const [line] = await office.billLines(draft);
      await office.write('erp_sales_bill_line', { id: line.id, order_line: order.lines[1] });
      await office.did('sales', 'reopen', order);
      const answer = await office.call('sales', 'DELETE', `/data/erp_sales_order_line/${order.lines[1]}`);
      expect(answer).toMatchObject({ ok: false, status: 409 });
      expect(answer.message).toContain(`is not deleted, because ${bill_number} names it`);
      expect(await office.call('accounts', 'DELETE', `/data/erp_sales_bill/${draft.id}`)).toMatchObject({ ok: true });
      expect(await office.call('sales', 'DELETE', `/data/erp_sales_order_line/${order.lines[1]}`)).toMatchObject({ ok: true });
      await office.did('sales', 'confirm', order);
    });

    it('rule 40: a delivery is not reversed while its goods are billed', async () => {
      const order = await sold(0);
      const [first, second] = [await office.delivered(order.lines[0], 3), await office.delivered(order.lines[0], 2)];
      await office.billed(order);
      const answer = await office.reverseGoods('sales', second);
      expect(answer).toMatchObject({ status: 409, code: 'GOODS_ARE_BILLED' });
      const [bill] = await office.rows('erp_sales_bill');
      expect(answer.message).toContain(`DESK is billed with ${bill.bill_number}`);
      await office.reversed(bill as { id: string });
      expect(await office.reverseGoods('sales', second)).toMatchObject({ ok: true });
      expect(await office.sums(await office.billed(order))).toEqual([540, 0, 540]);
      expect(await office.reverseGoods('sales', first)).toMatchObject({ status: 409, code: 'GOODS_ARE_BILLED' });
    });

    it('rule 40: nor as of a day on which they were still billed', async () => {
      const order = await sold(0, { order_date: day(-6) });
      const delivery = await office.delivered(order.lines[0], 3, { date: day(-5) });
      const [draft] = await office.made(office.bill(order));
      expect(await office.editBill(draft, { bill_date: day(-4) })).toMatchObject({ ok: true });
      await office.reversed(await office.posted(draft), day(-2));
      const answer = await office.reverseGoods('sales', delivery, { delivery_date: day(-3) });
      expect(answer).toMatchObject({ status: 409, code: 'GOODS_ARE_BILLED' });
      expect(await office.reverseGoods('sales', delivery, { delivery_date: day(-2) })).toMatchObject({ ok: true });
    });

    it('stage 1: a movement with a billed line is not reversed before the bill is', async () => {
      const movement = await given();
      const bill = await office.posted(await at(150, await office.made(office.billGoods(movement))));
      const answer = await office.press('erp_stock_movement', 'erp_reverse_movement', movement.id, 'manager');
      expect(answer).toMatchObject({ status: 409, code: 'GOODS_ARE_BILLED' });
      expect(answer.message).toContain((await office.head(bill)).bill_number);
      await office.reversed(bill);
      expect(await office.press('erp_stock_movement', 'erp_reverse_movement', movement.id, 'manager')).toMatchObject({ ok: true });
      expect(await office.progress(movement.lines[0], 'erp_stock_movement_line')).toEqual({ billed: 0, to_bill: 0 });
    });

    it('stage 1: nor as of a day on which it was still billed', async () => {
      const movement = await given('NORTH', 3, day(-5));
      const [draft] = await office.made(office.billGoods(movement));
      expect(await office.editBill(draft, { bill_date: day(-4) })).toMatchObject({ ok: true });
      await at(150, [draft]);
      await office.reversed(await office.posted(draft), day(-2));
      const back = (movement_date: string) => office.press('erp_stock_movement', 'erp_reverse_movement', movement.id, 'manager', { movement_date });
      // Billed from the fourth day before today to the third.
      for (const wanted of [day(-5), day(-3)]) {
        const answer = await back(wanted);
        expect(answer).toMatchObject({ status: 409, code: 'GOODS_ARE_BILLED' });
        expect(answer.message).toContain(`Line 1: on ${day(-3)}, more DESK would be billed than had been delivered. Use a later date.`);
      }
      expect(await office.rows('erp_stock_movement', { status: 'reversal' })).toEqual([]);
      expect(await back(day(-2))).toMatchObject({ ok: true });
      expect(await office.progress(movement.lines[0], 'erp_stock_movement_line')).toEqual({ billed: 0, to_bill: 0 });
    });
  });
});
