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
    expect(await office.proposed(SALES, bill)).toEqual({ date: day(-5), counted: null });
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

  it('is refused for a movement that a supplier billed, which names the bill', async () => {
    const movement = await office.receive('MAIN', [{ item: 'DESK', quantity: 2, unit_cost: 10 }], { supplier: office.idOf('MILL') });
    const [bill] = await office.from.made(office.from.billGoods(movement));
    await office.from.posted(bill);
    const refused = await office.correct('erp_stock_movement', movement);
    expect(refused).toMatchObject({ ok: false, status: 409, code: 'NOT_CORRECTED' });
    expect(refused.message).toContain((await office.from.head(bill)).bill_number);
    expect(await office.status(movement.id)).toBe('posted');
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
