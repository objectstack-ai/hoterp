import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day, UNITS } from '../../fixtures/stock-company';
import { openBilling, type Billing } from './acts';
import { stepsOf } from './steps';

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

  const { sold, given, at, refused } = stepsOf(() => office);

  it('a draft may name a line that was added to a reopened order: it has no price before the order is confirmed again', async () => {
    const order = await office.ordered({ lines: [{ item: 'SCREW', quantity: 100, price: 1 }] });
    expect(await office.press('erp_sales_order', 'erp_reopen_sales_order', order.id, 'sales')).toMatchObject({ ok: true });
    const added = await office.create('sales', 'erp_sales_order_line', { sales_order: order.id, item: office.idOf('SCREW'), warehouse: office.idOf('MAIN'), quantity: 2, unit: 'XBX', price: 40 });
    // Rule 51: in the base unit it has none either.
    const pieces = await office.create('sales', 'erp_sales_order_line', { sales_order: order.id, item: office.idOf('DESK'), warehouse: office.idOf('MAIN'), quantity: 2, price: 180 });
    const bill = await office.draftSalesBill({ lines: [{ order_line: added.id, quantity: 1 }, { order_line: added.id, quantity: 1, unit: 'XBX' }, { order_line: added.id, quantity: 1, unit: 'H87' }, { order_line: pieces.id, quantity: 1 }] });
    const lines = (await office.rows('erp_sales_bill_line', { sales_bill: bill.id })).sort((one, other) => Number(one.line_number) - Number(other.line_number));
    expect(lines.map(({ unit, base_quantity, price }) => [unit, base_quantity, price ?? null])).toEqual([['XBX', 200, null], ['XBX', 200, null], ['H87', 1, null], ['H87', 1, null]]);
  });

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

    it.each(['bill', 'settled_outside'])('takes no field of a credit on a line of the kind %s, so its goods are not billed twice', async (kind) => {
      const by = kind === 'bill' ? 'accounts' : 'accountsManager';
      const order = await sold(5);
      const earlier = await office.posted(await office.draftSalesBill({ lines: [{ price: 5 }] }));
      const [another] = await office.billLines(earlier);
      const [draft] = await office.made(kind === 'bill' ? office.bill(order) : office.settle(order.lines));
      const [line] = await office.billLines(draft);
      const credited = { credited_line: another.id };
      for (const values of [{ price_only: true }, credited, { ...credited, quantity: 7 }, { ...credited, price_only: true }]) {
        const no = { ok: false, status: 409, message: 'Credited Line and Price Only are for the lines of a credit. Leave both empty here.' };
        expect(await office.editBillLine(line.id, values)).toMatchObject(no);
        expect(await office.addBillLine(draft, { order_line: order.lines[0], quantity: 1, ...values })).toMatchObject(no);
      }
      expect(await office.billLines(draft)).toMatchObject([{ quantity: 5, base_quantity: 5, price_only: false }]);
      // A form sends them along empty, and every change of the quantity goes into the base quantity.
      expect(await office.editBillLine(line.id, { credited_line: null, price_only: false, quantity: 7 })).toMatchObject({ ok: true });
      expect(await office.billLines(draft)).toMatchObject([{ quantity: 7, base_quantity: 7 }]);
      await refused(draft, '7 DESK are too many. 5 have been delivered', by);
      expect(await office.editBillLine(line.id, { quantity: 5 })).toMatchObject({ ok: true });
      await office.posted(draft, by);
      expect(await office.progress(order.lines[0])).toEqual({ billed: 5, to_bill: 0 });
      expect(await office.bill(order)).toMatchObject({ ok: false });
      expect(await office.owes()).toBe(kind === 'bill' ? 905 : 5);
    });

    it.each(['bill', 'settled_outside'])('refuses a line that was entered for a credit on what is now of the kind %s', async (kind) => {
      const order = await sold(5);
      const [made] = await office.made(office.bill(order));
      const [billed] = await office.billLines(await office.posted(made));
      const credit = await office.draftSalesBill({ kind: 'credit', note: 'Given away.', lines: [{ order_line: order.lines[0], credited_line: billed.id, price_only: true, quantity: 1, price: 180 }] });
      expect(await office.editBill(credit, { kind })).toMatchObject({ ok: true });
      await refused(credit, /Line 1: it was entered for a credit\. Delete the line/, 'accountsManager');
      expect(await office.progress(order.lines[0])).toEqual({ billed: 5, to_bill: 0 });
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

      it('has the confirmed price on a line that a person writes, for the unit of that line, which is the confirmed one when it names none (EX-03-187)', async () => {
        const order = await changed({ quantity: 2000, unit: 'H87', price: 0.25 });
        const bill = await office.draftSalesBill({ lines: [{ order_line: order.lines[0], quantity: 5 }, { order_line: order.lines[0], quantity: 1000, unit: 'H87' }] });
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

  describe('What a line takes', () => {
    it('is the tax rate of its order, also when the draft gets another customer: only a line without an order takes a rate anew (rule 53)', async () => {
      const [twenty, five] = [await office.rate(20), await office.rate(5)];
      await office.write('erp_customer', { id: office.idOf('SOUTH'), tax_rate: office.idOf(five) });
      const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 5, price: 180, tax: twenty }] });
      await office.delivered(order.lines[0], 5);
      const [bill] = await office.made(office.bill(order));
      expect(await office.addBillLine(bill, { category: office.idOf('Freight'), quantity: 1, price: 100 })).toMatchObject({ ok: true });
      expect(await office.sums(bill)).toEqual([1000, 180, 1180]);
      expect(await office.editBill(bill, { customer: office.idOf('SOUTH') })).toMatchObject({ ok: true });
      expect((await office.billLines(bill)).map(({ tax_rate }) => tax_rate)).toEqual([twenty, five].map(office.idOf));
      expect(await office.sums(bill)).toEqual([1000, 185, 1185]);
    });

    it('is the price on the day of the movement where goods were sold without an order, by hand and by Bill (rule 51)', async () => {
      for (const [valid_from, price] of [[day(-10), 180], [day(-2), 200]] as const)
        await office.create('masterData', 'erp_sales_price', { item: office.idOf('DESK'), currency: 'USD', unit: 'H87', valid_from, price });
      const movement = await given('NORTH', 3, day(-5));
      const byHand = await office.draftSalesBill({ bill_date: day(), lines: [{ movement_line: movement.lines[0], quantity: 1 }] });
      expect(await office.lines(byHand)).toEqual([[1, 'H87', 180, 180]]);
      const [made] = await office.made(office.billGoods(movement));
      expect(await office.lines(made)).toEqual([[2, 'H87', 180, 360]]);
    });

    it.each([[40, 20], [40, 40], [0, 0]])('is not posted when its order was confirmed again with another number since: a box at %d, then at %d', async (before, after) => {
      const order = await office.ordered({ lines: [{ item: 'SCREW', quantity: 4, unit: 'XBX', price: before }] });
      const bill = await office.draftSalesBill({ lines: [{ order_line: order.lines[0], quantity: 1, unit: 'XBX' }] });
      expect(await office.press('erp_sales_order', 'erp_reopen_sales_order', order.id, 'sales')).toMatchObject({ ok: true });
      await office.unitHolds('SCREW', 'XBX', 100);
      // Only a line that got another unit takes what a unit holds now, also when it is changed back (rule 26).
      for (const values of [{ unit: 'H87' }, { unit: 'XBX', price: after }]) expect(await office.call('sales', 'PATCH', `/data/erp_sales_order_line/${order.lines[0]}`, values)).toMatchObject({ ok: true });
      expect(await office.press('erp_sales_order', 'erp_confirm_sales_order', order.id, 'sales')).toMatchObject({ ok: true });
      await office.receive('MAIN', [{ item: 'SCREW', quantity: 400 }]);
      expect(await office.tried('sales', { with: 'NORTH', lines: [{ for: order.lines[0], quantity: 4, unit: 'XBX' }] })).toMatchObject({ ok: true });
      await refused(bill, /Line 1: the unit of SCREW holds 200 on this line and 100 on SO-\d+\. Delete the line and enter it again\./);
      expect((await office.postBill(bill)).message).not.toContain('has changed on'); // one reason for the line, also when its price is another one
      expect(await office.progress(order.lines[0])).toEqual({ billed: 0, to_bill: 400 });
    });

    it('is not compared with an order line of which nobody knows what its unit held: the price says that it changed', async () => {
      const order = await office.ordered({ lines: [{ item: 'SCREW', quantity: 4, unit: 'XBX', price: 40 }] });
      const bill = await office.draftSalesBill({ lines: [{ order_line: order.lines[0], quantity: 1, unit: 'XBX' }] });
      // Confirmed before there were bills, so nothing was kept, and its unit was changed since.
      const kept = { confirmed_quantity: null, confirmed_unit: null, confirmed_price: null, confirmed_discount: null };
      await office.stack.kernel.getService<any>('objectql').update('erp_sales_order_line', { id: order.lines[0], ...kept, unit_changed: true }, { context: { isSystem: true } });
      await refused(bill, /Line 1: the price, the discount or the tax rate of SCREW has changed on SO-/);
      expect((await office.postBill(bill)).message).not.toContain('the unit of');
    });

    it('is not posted for a movement that was posted with another number after the line was saved', async () => {
      await office.receive('MAIN', [{ item: 'SCREW', quantity: 800 }]);
      const issue = await office.draft({ type: 'issue', from: 'MAIN', reason: 'sale', customer: office.idOf('NORTH'), lines: [{ item: 'SCREW', quantity: 4, unit: 'XBX' }] });
      const [{ id: moved }] = await office.rows('erp_stock_movement_line', { stock_movement: issue.id });
      const named = { movement_line: moved, quantity: 2, unit: 'XBX', price: 40 };
      const bill = await office.draftSalesBill({ lines: [named] });
      await office.unitHolds('SCREW', 'XBX', 100);
      expect(await office.post(issue.id)).toMatchObject({ ok: true });
      await refused(bill, /Line 1: the unit of SCREW holds 200 on this line and 100 on SM-\d+\. Delete the line and enter it again\./);
      await office.posted(await office.draftSalesBill({ lines: [named] }));
      expect(await office.progress(moved, 'erp_stock_movement_line')).toEqual({ billed: 200, to_bill: 200 });
    });

    it('EX-03-271: is not posted when a unit of its own holds something else by now, until the line is saved anew', async () => {
      await office.unitHolds('OIL', UNITS.can, 1);
      const order = await office.ordered({ lines: [{ item: 'OIL', quantity: 10, price: 10 }] });
      await office.delivered(order.lines[0], 10);
      const [bill] = await office.made(office.bill(order));
      const [line] = await office.billLines(bill);
      const save = async () => expect(await office.editBillLine(line.id, { quantity: 2, unit: UNITS.can })).toMatchObject({ ok: true });
      await save();
      await office.unitHolds('OIL', UNITS.can, 5);
      await refused(bill, /^Line 1: the unit of OIL held 1 when the line was saved and holds 5 now\. Enter the quantity again and save the line\.$/);
      await save();
      expect((await office.billLines(bill)).map(({ base_quantity }) => Number(base_quantity))).toEqual([10]);
      expect(await office.lines(bill)).toEqual([[2, UNITS.can, 50, 100]]);
      await office.posted(bill);
      expect(await office.progress(order.lines[0])).toEqual({ billed: 10, to_bill: 0 });
    });

    it('nor for goods of a movement, in a unit that the movement did not have', async () => {
      await office.receive('MAIN', [{ item: 'SCREW', quantity: 400 }]);
      const movement = await office.issue('MAIN', [{ item: 'SCREW', quantity: 400 }], { customer: office.idOf('NORTH') });
      const bill = await office.draftSalesBill({ lines: [{ movement_line: movement.lines[0], quantity: 1, unit: 'XBX', price: 40 }] });
      await office.unitHolds('SCREW', 'XBX', 100);
      await refused(bill, /Line 1: the unit of SCREW held 200 when the line was saved and holds 100 now\./);
      await office.unitHolds('SCREW', 'XBX', 200);
      await office.posted(bill);
    });

    it('is what the unit held when the order was confirmed or the movement posted, whatever it holds now (rule 51)', async () => {
      const order = await office.ordered({ lines: [{ item: 'SCREW', quantity: 10, unit: 'XBX', price: 40 }] });
      await office.receive('MAIN', [{ item: 'SCREW', quantity: 2400 }]);
      expect(await office.tried('sales', { with: 'NORTH', lines: [{ for: order.lines[0], quantity: 10, unit: 'XBX' }] })).toMatchObject({ ok: true });
      const movement = await office.issue('MAIN', [{ item: 'SCREW', quantity: 2, unit: 'XBX' }], { customer: office.idOf('NORTH') });
      await office.unitHolds('SCREW', 'XBX', 250);

      const bill = await office.draftSalesBill({ lines: [{ order_line: order.lines[0], quantity: 4, unit: 'XBX' }, { movement_line: movement.lines[0], quantity: 2, unit: 'XBX', price: 50 }] });
      const inBaseUnits = async () => (await office.billLines(bill)).map(({ base_quantity }) => Number(base_quantity));
      expect(await inBaseUnits()).toEqual([800, 400]);
      const [first] = await office.billLines(bill);
      expect(await office.editBillLine(first.id, { quantity: 10 })).toMatchObject({ ok: true });
      expect(await inBaseUnits()).toEqual([2000, 400]);
      expect(await office.lines(bill)).toEqual([[10, 'XBX', 40, 400], [2, 'XBX', 50, 100]]);
      await office.posted(bill);
      expect(await office.progress(order.lines[0])).toEqual({ billed: 2000, to_bill: 0 });
      expect(await office.progress(movement.lines[0], 'erp_stock_movement_line')).toEqual({ billed: 400, to_bill: 0 });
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
