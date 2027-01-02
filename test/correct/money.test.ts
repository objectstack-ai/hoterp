import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import { openExporting, type ExportOffice } from '../money/export/acts';
import { ownerOf } from '../restored/bin';
import { correcting } from './acts';

const SALES = 'erp_sales_bill', PURCHASE = 'erp_purchase_bill', PAID_IN = 'erp_customer_payment', PAID_OUT = 'erp_supplier_payment';
const dated = (value: unknown) => (value instanceof Date ? value.toISOString() : String(value)).slice(0, 10);
type Bill = { id: string };

/** Rules 408 to 410 of docs/stages/07/design.md, for bills, credits and payments. */
describe('Correct, on bills, credits and payments', () => {
  let office: ExportOffice & ReturnType<typeof correcting>;
  beforeAll(async () => {
    const room = await openExporting();
    office = { ...room, ...correcting(room) };
  });
  afterAll(() => office?.close());
  beforeEach(() => office.empty());
  afterEach(async () => {
    await office.billsAddUp();
    await office.received.addsUp();
    await office.paid.addsUp();
  });

  /** 2 DESK of an order at 250.00 with 10 percent tax, billed on T−5 with 30 days, and the order says 205.00 by now. */
  const wrongPrice = async () => {
    await office.rate(10);
    await office.terms('30 days', 30);
    const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 2, price: 250, tax: '10 percent' }], payment_terms: office.idOf('30 days') });
    await office.delivered(order.lines[0], 2, { date: day(-5) });
    const [bill] = await office.made(office.bill(order));
    await office.dated(bill, day(-5));
    await office.posted(bill);
    expect(await office.sums(bill)).toEqual([500, 50, 550]);
    await office.did('sales', 'reopen', order);
    await office.editOrderLine('sales', order.lines[0], { price: 205 });
    await office.did('sales', 'confirm', order);
    return { order, bill };
  };

  it('EX-07-273: a bill with a wrong price', async () => {
    const { order, bill } = await wrongPrice();
    expect(await office.proposed(SALES, bill)).toEqual({ date: day(-5), counted: null, left: null });
    const { original, reversal, draft, lines, said } = await office.corrected(SALES, bill);
    expect([Number(reversal.total), dated(reversal.bill_date)]).toEqual([-550, day(-5)]);
    expect(lines).toMatchObject([{ order_line: order.lines[0] }]);
    expect(said).toMatchObject({ other_prices: '1', drafts: [{ number: draft.bill_number, date: day(-5), reversal: reversal.bill_number }] });
    expect(await office.sums(draft as Bill)).toEqual([410, 41, 451]);
    await office.posted(draft as Bill);
    expect(await office.head(draft as Bill)).toMatchObject({ status: 'posted', replaces: original.bill_number });
    expect([await office.sums(draft as Bill), dated(draft.bill_date), dated(draft.due_date)]).toEqual([[410, 41, 451], day(-5), day(25)]);
    expect(await office.progress(order.lines[0])).toMatchObject({ billed: 2 });
    const exported = await office.exported(day());
    expect(await office.documentsIn(exported)).toEqual([draft.id]);
  });

  it('EX-07-273: the same after the bill was exported', async () => {
    const { bill } = await wrongPrice();
    const first = await office.exported(day());
    expect(await office.documentsIn(first)).toEqual([bill.id]);
    expect(await office.proposed(SALES, bill)).toMatchObject({ date: day() });
    const { reversal, draft } = await office.corrected(SALES, bill);
    expect([dated(reversal.bill_date), Number(reversal.total), dated(draft.bill_date), dated(draft.due_date)]).toEqual([day(), -550, day(), day(30)]);
    await office.posted(draft as Bill);
    expect(await office.documentsIn(await office.exported(day()))).toEqual([reversal.id, draft.id].sort());
  });

  it.each([['T−5', -5, 25], ['T−40', -40, 0]])('EX-07-278: the due date of a supplier\'s bill of %s', async (_, ago, due) => {
    await office.terms('30 days', 30);
    const bill = await office.from.posted(await office.draftPurchaseBill({ bill_date: day(ago), payment_terms: office.idOf('30 days'), lines: [{ price: 80 }] }));
    await office.exported(day());
    expect(await office.proposed(PURCHASE, bill)).toMatchObject({ date: day() });
    const { draft } = await office.corrected(PURCHASE, bill);
    expect([dated(draft.bill_date), dated(draft.due_date)]).toEqual([day(), day(due)]);
  });

  it('EX-07-279: a payment is corrected', async () => {
    office.know('Second Bank', (await office.create('accountsManager', 'erp_money_account', { name: 'Second Bank', kind: 'bank', currency: 'USD' })).id);
    const bill = await office.received.owes({ amount: 1000, date: day(-4) });
    const payment = await office.received.paid({ amount: 400, date: day(-2), reference: 'CHQ 12', lines: [{ for: bill, amount: 400 }] });
    const { draft, lines, said } = await office.corrected(PAID_IN, payment);
    expect(await office.received.open(bill)).toBe(1000);
    expect([dated(draft.payment_date), Number(draft.amount), draft.reference, draft.money_account, lines.length]).toEqual([day(-2), 400, 'CHQ 12', office.idOf('Bank'), 1]);
    expect(said.redirectUrl).toContain(draft.id);
    expect(await office.call('accounts', 'PATCH', `/data/${PAID_IN}/${draft.id}`, { money_account: office.idOf('Second Bank') })).toMatchObject({ ok: true });
    expect(await office.received.postPayment(draft.id)).toMatchObject({ ok: true });
    expect([await office.received.open(bill), await office.received.open(draft.id)]).toEqual([600, 0]);
  });

  it('EX-07-275: Accounts may not, and the manager may', async () => {
    const bill = await office.received.owes({ amount: 100 });
    expect(await office.correct(SALES, { id: bill }, undefined, 'accounts')).toMatchObject({ ok: false, status: 403 });
    expect(await office.head({ id: bill })).toMatchObject({ status: 'posted' });
    await office.corrected(SALES, { id: bill });
  });

  it('a payment keeps what it wrote off, and the answer names what was matched beside its lines', async () => {
    const [first, second] = [await office.received.owes({ amount: 100 }), await office.received.owes({ amount: 60 })];
    const payment = await office.received.paid({ amount: 150, lines: [{ for: first, amount: 95, written_off: 5, write_off_reason: 'bank_charge' }] });
    expect(await office.received.match([second, payment.id])).toMatchObject({ ok: true });
    expect(await office.received.open(second)).toBe(5);
    const { draft, said } = await office.corrected(PAID_IN, payment);
    const [{ bill_number }] = await office.rows(SALES, { id: second });
    expect(said).toMatchObject({ to_match: bill_number });
    expect([await office.received.open(first), await office.received.open(second)]).toEqual([100, 60]);
    expect(await office.received.postPayment(draft.id)).toMatchObject({ ok: true });
    expect([await office.received.open(first), await office.received.open(second)]).toEqual([0, 60]);
  });

  it('a bill that was paid names the payment, to be matched with the new one', async () => {
    const bill = await office.received.owes({ amount: 100 });
    const payment = await office.received.paid({ amount: 100, lines: [{ for: bill, amount: 100 }] });
    const { said } = await office.corrected(SALES, { id: bill });
    expect(said).toMatchObject({ to_match: payment.number });
    expect(await office.received.open(payment.id)).toBe(-100);
  });

  it('a payment to a supplier', async () => {
    const bill = await office.from.posted(await office.draftPurchaseBill({ lines: [{ price: 80 }] }));
    const payment = await office.paid.paid({ amount: 80, lines: [{ for: bill.id, amount: 80 }] });
    const { draft } = await office.corrected(PAID_OUT, payment);
    expect(await office.paid.postPayment(draft.id)).toMatchObject({ ok: true });
    expect(await office.paid.open(bill.id)).toBe(0);
  });

  it('a supplier\'s bill keeps what was typed from the paper', async () => {
    await office.rate(10);
    const order = await office.from.bought({ lines: [{ item: 'DESK', quantity: 3, price: 100, tax: '10 percent' }] });
    await office.from.came(order.lines[0], 3);
    const [bill] = await office.from.made(office.from.bill(order));
    const [line] = await office.from.billLines(bill);
    expect(await office.from.editBillLine(line.id, { price: 99.99, amount: 299.98 })).toMatchObject({ ok: true });
    expect(await office.from.typeTax(bill, 29.99)).toMatchObject({ ok: true });
    await office.from.withPaper(bill, { number: 'P-77' });
    const sums = await office.from.sums(bill);
    expect(sums).toEqual([299.98, 29.99, 329.97]);
    await office.from.posted(bill, { number: 'P-77' });
    const { draft, lines } = await office.corrected(PURCHASE, bill);
    expect([await office.from.sums(draft as Bill), draft.supplier_bill_number, Number(draft.total_on_paper)]).toEqual([sums, 'P-77', 329.97]);
    expect(lines).toMatchObject([{ order_line: order.lines[0], amount_typed: true }]);
    expect(Number(lines[0].price)).toBe(99.99);
    expect(await office.from.postBill(draft as Bill)).toMatchObject({ ok: true });
    expect(await office.from.progress(order.lines[0])).toMatchObject({ billed: 3 });
  });

  it('a credit comes back with the bill lines that it names, and is matched with that bill again', async () => {
    const { bill } = await office.sold(10);
    const credit = await office.posted(await office.draftCredit(bill, [{ price: 20, quantity: 10 }]));
    expect(await office.received.open(bill.id)).toBe(1600);
    const { draft, lines } = await office.corrected(SALES, credit);
    expect(await office.received.open(bill.id)).toBe(1800);
    expect(lines).toMatchObject([{ price_only: true, credited_line: (await office.billLines(bill))[0].id }]);
    expect(await office.sums(draft as Bill)).toEqual(await office.sums(credit));
    await office.posted(draft as Bill);
    expect(await office.received.open(bill.id)).toBe(1600);
  });

  it('an opening amount, and what was settled outside', async () => {
    const opening = await office.posted(await office.draftSalesBill({ kind: 'opening', opening_amount: 70 }), 'accountsManager');
    const again = await office.corrected(SALES, opening);
    expect([Number(again.draft.opening_amount), again.draft.reference]).toEqual([70, again.original.reference]);
    expect(await office.postBill(again.draft as Bill, 'accountsManager')).toMatchObject({ ok: true });

    const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 2, price: 50 }] });
    await office.delivered(order.lines[0], 2);
    const settled = await office.posted((await office.made(office.settle(order.lines)))[0], 'accountsManager');
    const { draft } = await office.corrected(SALES, settled);
    expect(await office.sums(draft as Bill)).toEqual(await office.sums(settled));
    expect(await office.postBill(draft as Bill, 'accountsManager')).toMatchObject({ ok: true });
    expect(await office.progress(order.lines[0])).toMatchObject({ billed: 2 });
  });

  describe('while large payments and bills need an approval', () => {
    let settings: string;
    beforeAll(async () => {
      settings = (await office.stack.seed('erp_settings', [{ key: 'settings', approve_payments_above: 100, approve_bills_above: 100 }]))[0].id as string;
    });
    afterAll(() => office.write('erp_settings', { id: settings, approve_payments_above: null, approve_bills_above: null }));
    const says = async (object: string, { id }: Bill) => (await office.rows(object, { id }))[0].approval;

    it('the draft of an approved bill says at once that it needs one anew', async () => {
      const bill = await office.draftPurchaseBill({ lines: [{ price: 500 }] });
      expect(await says(PURCHASE, bill)).toBe('needed');
      const approve = async ({ id }: Bill) => office.press(PURCHASE, 'erp_approve_purchase_bill', id, 'accountsManager', await office.asRead(PURCHASE, id));
      expect(await approve(bill)).toMatchObject({ ok: true });
      await office.from.posted(bill);
      const { draft } = await office.corrected(PURCHASE, bill);
      expect([draft.approval, draft.approved_by ?? null]).toEqual(['needed', null]);
      expect(await office.from.postBill(draft as Bill)).toMatchObject({ ok: false });
      expect(await approve(draft as Bill)).toMatchObject({ ok: true });
      expect(await office.from.postBill(draft as Bill)).toMatchObject({ ok: true });
    });

    it('the draft of a small payment and of a small refund says that it needs none', async () => {
      const bill = await office.from.posted(await office.draftPurchaseBill({ lines: [{ price: 50 }] }));
      const payment = await office.paid.draftPayment({ amount: 50, lines: [{ for: bill.id, amount: 50 }] });
      const advance = await office.received.paid({ amount: 50 });
      const refund = await office.received.draftPayment({ kind: 'paid_back', amount: 50, lines: [{ for: advance.id, amount: 50 }] });
      for (const [object, document, till] of [[PAID_OUT, payment, office.paid], [PAID_IN, refund, office.received]] as const) {
        expect(await says(object, document), object).toBe('not_needed');
        expect(await till.postPayment(document.id), object).toMatchObject({ ok: true });
        const { draft } = await office.corrected(object, document);
        expect(draft.approval, object).toBe('not_needed');
        expect(await till.postPayment(draft.id), object).toMatchObject({ ok: true });
      }
    });
  });

  it('says that it is dated today where only the reversal finds out that the day of the document is too early', async () => {
    const { bill, delivery } = await office.sold(2, { on: day(-5) });
    expect(await office.reverseBill(bill)).toMatchObject({ ok: true });
    // The window cannot know: whoever corrects a delivery may not read bills.
    expect(await office.proposed('erp_delivery', delivery)).toMatchObject({ date: day(-5) });
    const { reversal, draft, said } = await office.corrected('erp_delivery', delivery);
    expect([dated(reversal.delivery_date), dated(draft.delivery_date), said.dated_today]).toEqual([day(), day(), day()]);
    expect(said.redirectUrl).toContain(draft.id);
  });

  it('proposes today for a bill in a closed period of the accounts, and takes it', async () => {
    const { bill } = await office.sold(2, { on: day(-5) });
    const [closing] = await office.stack.seed('erp_accounts_closing', [{ closed_through: day(-2) }]);
    try {
      expect(await office.proposed(SALES, bill)).toMatchObject({ date: day() });
      const { reversal, draft, said } = await office.corrected(SALES, bill);
      expect([dated(reversal.bill_date), dated(draft.bill_date), said.dated_today]).toEqual([day(), day(), day()]);
    } finally {
      await office.stack.kernel.getService<any>('objectql').delete('erp_accounts_closing', { where: { id: closing.id }, context: { isSystem: true } });
    }
  });

  it('names each line with another discount or tax rate, and no other', async () => {
    await office.rate(10);
    await office.rate(20);
    const line = { item: 'DESK', quantity: 1, price: 100, tax: '10 percent' };
    const order = await office.ordered({ lines: [line, line, line] });
    for (const one of order.lines) await office.delivered(one, 1);
    const [bill] = await office.made(office.bill(order));
    await office.posted(bill);
    await office.did('sales', 'reopen', order);
    await office.editOrderLine('sales', order.lines[0], { discount: 5 });
    await office.did('sales', 'confirm', order);
    // The app keeps the rate of a line that is billed. One that has another all the same is beneath it.
    await office.write('erp_sales_order_line', { id: order.lines[2], tax_rate: office.idOf('20 percent'), confirmed_tax_rate: office.idOf('20 percent') });
    const { draft, lines, said } = await office.corrected(SALES, bill);
    expect(said.other_prices).toBe('1, 3');
    expect(lines.map(({ discount, tax_rate }) => [Number(discount), office.codeOf(tax_rate) ?? tax_rate])).toEqual([5, 0, 0].map((discount, i) => [discount, office.codeOf(office.idOf(i === 2 ? '20 percent' : '10 percent')) ?? office.idOf(i === 2 ? '20 percent' : '10 percent')]));
    expect(await office.sums(draft as Bill)).toEqual([295, 39.5, 334.5]);
  });

  describe('where a unit was changed since', () => {
    afterEach(() => office.empty());
    /** 4 XBX of 200 SCREW are ordered at 40.00 and delivered, and what is made of them is posted. Then the order is confirmed again with 100 in each. */
    const billedThenOther = async (make: (order: { id: string; lines: string[] }) => ReturnType<typeof office.bill>, by: 'accounts' | 'accountsManager' = 'accounts') => {
      const order = await office.ordered({ lines: [{ item: 'SCREW', quantity: 4, unit: 'XBX', price: 40 }] });
      await office.receive('MAIN', [{ item: 'SCREW', quantity: 2000 }]);
      expect(await office.tried('sales', { with: 'NORTH', lines: [{ for: order.lines[0], quantity: 1, unit: 'XBX' }] })).toMatchObject({ ok: true });
      const [bill] = await office.made(make(order));
      await office.posted(bill, by);
      await office.did('sales', 'reopen', order);
      await office.unitHolds('SCREW', 'XBX', 100);
      for (const unit of ['H87', 'XBX']) await office.editOrderLine('sales', order.lines[0], { unit });
      await office.editOrderLine('sales', order.lines[0], { price: 40 });
      await office.did('sales', 'confirm', order);
      return { order, bill };
    };

    it('a bill takes the number that the order line has now, and the answer names the line', async () => {
      const { bill } = await billedThenOther((order) => office.bill(order));
      const { draft, lines, said } = await office.corrected(SALES, bill);
      expect([said.other_prices, said.other_units]).toEqual([undefined, '1 (200 → 100)']);
      expect(lines.map(({ quantity, unit, base_units_per_unit, base_quantity, price }) => [quantity, unit, base_units_per_unit, base_quantity, price].map(String))).toEqual([['1', 'XBX', '100', '100', '40']]);
      await office.posted(draft as Bill);
    });

    it('EX-07-289: where only the item has another number, the draft counts as the order line does', async () => {
      const order = await office.ordered({ lines: [{ item: 'SCREW', quantity: 2, unit: 'XBX', price: 20 }] });
      await office.receive('MAIN', [{ item: 'SCREW', quantity: 400 }]);
      expect(await office.tried('sales', { with: 'NORTH', lines: [{ for: order.lines[0], quantity: 2, unit: 'XBX' }] })).toMatchObject({ ok: true });
      const [bill] = await office.made(office.bill(order));
      await office.posted(bill);
      await office.unitHolds('SCREW', 'XBX', 100);
      const { draft, lines, said } = await office.corrected(SALES, bill);
      expect([said.other_prices, said.other_units]).toEqual([undefined, undefined]);
      expect([Number(lines[0].quantity), lines[0].unit, (await office.sums(draft as Bill))[0]]).toEqual([2, 'XBX', 40]);
      await office.posted(draft as Bill);
      const [line] = await office.rows(`${SALES}_line`, { sales_bill: draft.id });
      const [ordered] = await office.rows('erp_sales_order_line', { id: order.lines[0] });
      expect([line.base_quantity, ordered.base_quantity, ordered.to_bill_quantity ?? 0].map(Number)).toEqual([400, 400, 0]);
    });

    it('is refused at Post, with both numbers, when the order is confirmed with another one in between', async () => {
      const order = await office.ordered({ lines: [{ item: 'SCREW', quantity: 4, unit: 'XBX', price: 40 }] });
      await office.receive('MAIN', [{ item: 'SCREW', quantity: 2000 }]);
      expect(await office.tried('sales', { with: 'NORTH', lines: [{ for: order.lines[0], quantity: 1, unit: 'XBX' }] })).toMatchObject({ ok: true });
      const [bill] = await office.made(office.bill(order));
      await office.posted(bill);
      const { draft } = await office.corrected(SALES, bill);
      await office.did('sales', 'reopen', order);
      await office.unitHolds('SCREW', 'XBX', 100);
      for (const unit of ['H87', 'XBX']) await office.editOrderLine('sales', order.lines[0], { unit });
      await office.editOrderLine('sales', order.lines[0], { price: 40 });
      await office.did('sales', 'confirm', order);
      const refused = await office.call('accounts', 'POST', `/actions/${SALES}/erp_post_sales_bill/${draft.id}`, { params: {} });
      expect(refused).toMatchObject({ ok: false, status: 409 });
      expect(refused.message).toMatch(/200.*100/);
    });

    it('so does what was settled outside, which keeps its amount', async () => {
      const { bill } = await billedThenOther((order) => office.settle(order.lines), 'accountsManager');
      const { draft, lines, said } = await office.corrected(SALES, bill);
      expect([said.other_prices, said.other_units, Number(lines[0].base_quantity), Number(lines[0].amount)]).toEqual([undefined, '1 (200 → 100)', 100, 40]);
      await office.posted(draft as Bill, 'accountsManager');
    });

    it('is refused at Post when the item has lost the unit, until another one is chosen', async () => {
      const order = await office.ordered({ lines: [{ item: 'SCREW', quantity: 2, unit: 'XBX', price: 40 }] });
      await office.receive('MAIN', [{ item: 'SCREW', quantity: 2000 }]);
      expect(await office.tried('sales', { with: 'NORTH', lines: [{ for: order.lines[0], quantity: 2, unit: 'XBX' }] })).toMatchObject({ ok: true });
      const [bill] = await office.made(office.bill(order));
      await office.posted(bill);
      const [unit] = await office.rows('erp_item_unit', { item: office.idOf('SCREW'), unit: 'XBX' });
      expect(await office.call('masterData', 'DELETE', `/data/erp_item_unit/${unit.id}`)).toMatchObject({ ok: true });
      try {
        const { draft, lines, said } = await office.corrected(SALES, bill);
        expect(said.other_prices).toBeUndefined();
        const refused = await office.call('accounts', 'POST', `/actions/${SALES}/erp_post_sales_bill/${draft.id}`, { params: {} });
        expect(refused).toMatchObject({ ok: false, code: 'BILL_NOT_POSTED' });
        expect(refused.message).toMatch(/Line 1: .* is no longer a unit of SCREW\. Choose another unit/);
        expect(await office.call('accounts', 'PATCH', `/data/${SALES}_line/${lines[0].id}`, { unit: 'H87', quantity: 400 })).toMatchObject({ ok: true });
        await office.posted(draft as Bill);
      } finally {
        await office.create('masterData', 'erp_item_unit', { item: office.idOf('SCREW'), unit: 'XBX', base_units_per_unit: 200 });
      }
    });
  });

  it('what was settled outside takes the tax rate that the order has now, and keeps its amount', async () => {
    await office.rate(10);
    await office.rate(20);
    const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 2, price: 50, tax: '10 percent' }] });
    await office.delivered(order.lines[0], 2);
    const settled = await office.posted((await office.made(office.settle(order.lines)))[0], 'accountsManager');
    await office.write('erp_sales_order_line', { id: order.lines[0], tax_rate: office.idOf('20 percent'), confirmed_tax_rate: office.idOf('20 percent') });
    const { lines, said } = await office.corrected(SALES, settled);
    expect(lines).toMatchObject([{ tax_rate: office.idOf('20 percent') }]);
    expect(Number(lines[0].amount)).toBe(Number((await office.billLines(settled))[0].amount));
    expect(said.other_prices).toBe('1');
  });

  it('says that something was written off of a bill, and does not write it off again', async () => {
    const bill = await office.received.owes({ amount: 100 });
    expect(await office.received.writeOff([bill], 'bank_charge', 'accountsManager', 5)).toMatchObject({ ok: true });
    const { original, draft, said } = await office.corrected(SALES, { id: bill });
    expect(said).toMatchObject({ written_off: original.bill_number });
    await office.posted(draft as Bill, 'accountsManager');
    expect(await office.received.open(draft.id)).toBe(100);
  });

  it('what a person emptied on a bill stays empty', async () => {
    await office.terms('30 days', 30);
    await office.write('erp_customer', { id: office.idOf('NORTH'), payment_terms: office.idOf('30 days') });
    const bill = await office.draftSalesBill({ lines: [{ price: 5 }] });
    expect(await office.head(bill)).toMatchObject({ payment_terms: office.idOf('30 days') });
    expect(await office.editBill(bill, { payment_terms: null })).toMatchObject({ ok: true });
    await office.posted(bill);
    const { original, draft } = await office.corrected(SALES, bill);
    expect([original.payment_terms ?? null, draft.payment_terms ?? null]).toEqual([null, null]);
  });

  it('is refused for a movement that a supplier billed, which names the bill', async () => {
    const movement = await office.receive('MAIN', [{ item: 'DESK', quantity: 2, unit_cost: 10 }], { supplier: office.idOf('MILL') });
    const [bill] = await office.from.made(office.from.billGoods(movement));
    await office.from.posted(bill);
    const refused = await office.correct('erp_stock_movement', movement);
    expect(refused).toMatchObject({ ok: false, status: 409, code: 'NOT_CORRECTED' });
    expect(refused.message).toContain((await office.from.head(bill)).bill_number);
    expect(await office.status(movement.id)).toBe('posted');
  });

  it('deleting and restoring the draft changes the link on the posted document, and nothing else', async () => {
    await office.exchange('EUR', 1.1, day(-10));
    office.know('Euros', (await office.create('accountsManager', 'erp_money_account', { name: 'Euros', kind: 'bank', currency: 'EUR' })).id);
    const bought = await office.from.bought({ lines: [{ item: 'DESK', quantity: 10, price: 100 }] });
    await office.from.came(bought.lines[0], 10);
    const [accepted] = await office.from.made(office.from.bill(bought));
    expect(await office.from.editBillLine((await office.from.billLines(accepted))[0].id, { price: 102 })).toMatchObject({ ok: true });
    await office.from.withPaper(accepted);
    expect(await office.from.accept(accepted)).toMatchObject({ ok: true });
    expect(await office.from.postBill(accepted)).toMatchObject({ ok: true });
    const documents: [string, Bill][] = [
      [PURCHASE, accepted],
      [PURCHASE, await office.from.posted(await office.draftPurchaseBill({ currency: 'EUR', lines: [{ price: 100 }] }))],
      [SALES, await office.posted(await office.draftSalesBill({ currency: 'EUR', lines: [{ price: 100 }] }))],
      [PAID_IN, await office.received.paid({ amount: 100, money_account: office.idOf('Euros'), account_amount: 90 })],
      [PAID_OUT, await office.paid.paid({ amount: 100, money_account: office.idOf('Euros'), account_amount: 90 })],
    ];
    expect((await office.from.head(accepted)).difference_accepted_by).toBeTruthy();
    const drafts: Bill[] = [];
    for (const [object, document] of documents) drafts.push((await office.corrected(object, document)).draft as Bill);
    // All that has changed since is what a draft would take when it is saved again.
    await office.exchange('EUR', 1.5, day());
    await office.write('erp_money_account', { id: office.idOf('Euros'), currency: 'USD' });
    const owner = await ownerOf(office);
    for (const [i, [object, document]] of documents.entries()) {
      const read = async () => {
        const [{ corrected_by, updated_at: _, updated_by: __, ...kept }] = await office.rows(object, { id: document.id });
        return { link: corrected_by ?? null, kept };
      };
      const { kept } = await read();
      expect(await office.call('accounts', 'DELETE', `/data/${object}/${drafts[i].id}`), object).toMatchObject({ ok: true });
      expect(await read(), object).toEqual({ link: null, kept });
      expect((await owner.restore(object, drafts[i].id)).ok, object).toBe(true);
      expect(await read(), object).toEqual({ link: drafts[i].id, kept });
    }
  });

  it('the window answers as the person who asks, for what they may open and nothing else', async () => {
    const [bill, movement] = [await office.received.owes({ amount: 100 }), await office.receive('MAIN', [{ item: 'DESK', quantity: 1 }])];
    expect(await office.proposed(SALES, { id: bill })).toMatchObject({ date: expect.any(String) });
    expect(await office.proposed(SALES, { id: bill }, 'manager')).toBeUndefined();
    expect(await office.proposed('erp_stock_movement', movement)).toMatchObject({ date: expect.any(String) });
  });

  it('the draft of each is thrown away, and *corrected by* is empty then and filled again when it is restored', async () => {
    const documents: [string, Bill][] = [
      [SALES, await office.posted(await office.draftSalesBill({ lines: [{ price: 5 }] }))],
      [PURCHASE, await office.from.posted(await office.draftPurchaseBill({ lines: [{ price: 5 }] }))],
      [PAID_IN, await office.received.paid({ amount: 5 })],
      [PAID_OUT, await office.paid.paid({ amount: 5 })],
      ['erp_stock_movement', await office.receive('MAIN', [{ item: 'DESK', quantity: 1 }])],
    ];
    for (const [object, document] of documents) {
      const { draft } = await office.corrected(object, document);
      expect(await office.call(object === 'erp_stock_movement' ? 'manager' : 'accounts', 'DELETE', `/data/${object}/${draft.id}`), object).toMatchObject({ ok: true });
      expect((await office.rows(object, { id: document.id }))[0], object).toMatchObject({ status: 'reversed', corrected_by: null });
      const back = await (await ownerOf(office)).restore(object, draft.id);
      expect(back, `${object}: ${back.message}`).toMatchObject({ ok: true });
      expect((await office.rows(object, { id: document.id }))[0].corrected_by, object).toBe(draft.id);
    }
  });
});
