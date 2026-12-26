import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { crediting } from '../credits/acts';
import { creditingFromSuppliers, openCreditingFromSuppliers } from '../credits/supplier-acts';
import { till } from '../till';
import { billing } from './acts';

/**
 * What the page of a posted bill says about whether it is paid, and its button for the money: hoterp#522. Both sides do the same. The amounts are those of the bills below, worked out by hand.
 */
const openBoth = async () => {
  const office = await openCreditingFromSuppliers();
  const bought = { ...office, ...creditingFromSuppliers(office) };
  const billed = billing(office);
  const sold = { ...office, ...billed, ...crediting({ ...office, ...billed }) };
  return { office, bought, sold };
};
let both: Awaited<ReturnType<typeof openBoth>>;
beforeAll(async () => { both = await openBoth(); });
afterAll(() => both?.office.close());
beforeEach(() => both.office.empty());

const SIDES = {
  purchase: { bill: 'erp_purchase_bill', item: 'payable', payment: 'erp_supplier_payment', party: 'supplier', with: 'MILL', kind: 'paid', button: 'erp_pay_purchase_bill' },
  sales: { bill: 'erp_sales_bill', item: 'receivable', payment: 'erp_customer_payment', party: 'customer', with: 'NORTH', kind: 'received', button: 'erp_receive_for_sales_bill' },
} as const;

describe.each(['purchase', 'sales'] as const)('A posted bill, %s', (side) => {
  const of = SIDES[side];
  const desk = () => till(both.office, side);
  /** A posted bill of a category, so that no goods are needed. */
  const billOf = async (price: number, others: Record<string, unknown> = {}) => {
    const values = { with: of.with, lines: [{ price }], ...others };
    if (side === 'sales') {
      const draft = await both.office.draftSalesBill(values);
      expect(await both.sold.postBill(draft)).toMatchObject({ ok: true });
      return draft.id;
    }
    return (await both.bought.posted(await both.office.draftPurchaseBill(values))).id;
  };
  /** As the clerk reads it on the page: the bill, and its open item in the table below. */
  const page = async (id: string) => {
    const { data: { record } } = await both.office.call('accounts', 'GET', `/data/${of.bill}/${id}`);
    const [item] = record[of.item] ? await both.office.rows(`erp_${of.item}`, { id: record[of.item] }) : [];
    return {
      open: record.open_amount, state: item?.payment_state ?? null,
      parts: item && [item.paid_amount, item.credited_amount, item.written_off_amount].map(Number),
    };
  };
  const press = (id: string, by: 'accounts' | 'purchasing' | 'sales' = 'accounts') => both.office.press(of.bill, of.button, id, by, { money_account: both.office.idOf('Bank') });
  /** The numbers of the documents that settled it, as the second table shows them, without what was taken back. */
  const settledWith = async (id: string) => {
    const entries = await desk().settledOn(id);
    const items = await both.office.rows(`erp_${of.item}`);
    return entries.map(({ settled_with, kind, amount }) => [items.find((one) => one.id === settled_with)?.source_document_number ?? kind, Number(amount)]);
  };
  afterEach(() => desk().addsUp());

  it('is open, then partly paid, then paid, and names each payment', async () => {
    const bill = await billOf(100);
    expect(await page(bill)).toEqual({ open: 100, state: 'open', parts: [0, 0, 0] });
    const first = await desk().paid({ with: of.with, amount: 60, lines: [{ for: bill, amount: 60 }] });
    expect(await page(bill)).toEqual({ open: 40, state: 'partly_paid', parts: [60, 0, 0] });
    const second = await desk().paid({ with: of.with, amount: 40, lines: [{ for: bill, amount: 40 }] });
    expect(await page(bill)).toEqual({ open: 0, state: 'paid', parts: [100, 0, 0] });
    expect(await settledWith(bill)).toEqual([[first.number, -60], [second.number, -40]]);
    // A returned cheque: it is open again.
    expect(await desk().reversePayment(second.id)).toMatchObject({ ok: true });
    expect(await page(bill)).toEqual({ open: 40, state: 'partly_paid', parts: [60, 0, 0] });
  });

  it('is credited and not paid when a credit settles it', async () => {
    const [bill, credit] = [await billOf(100), await billOf(100, { kind: 'credit' })];
    expect(await desk().match([bill, credit])).toMatchObject({ ok: true });
    expect(await page(bill)).toEqual({ open: 0, state: 'credited', parts: [0, 100, 0] });
    // A credit is not something to pay.
    expect(await page(credit)).toEqual({ open: 0, state: null, parts: [0, -100, 0] });
    const [entry] = await desk().settledOn(bill);
    expect(await desk().undo(entry.id)).toMatchObject({ ok: true });
    expect(await page(bill)).toEqual({ open: 100, state: 'open', parts: [0, 0, 0] });
  });

  it('is paid when a credit covers a part and money the rest, and written off when nothing came', async () => {
    const [bill, credit, lost] = [await billOf(100), await billOf(30, { kind: 'credit' }), await billOf(5)];
    expect(await desk().match([bill, credit])).toMatchObject({ ok: true });
    expect(await page(bill)).toEqual({ open: 70, state: 'open', parts: [0, 30, 0] });
    await desk().paid({ with: of.with, amount: 69, lines: [{ for: bill, amount: 69, written_off: 1, write_off_reason: 'bank_charge' }] });
    expect(await page(bill)).toEqual({ open: 0, state: 'paid', parts: [69, 30, 1] });
    expect(await desk().writeOff([lost], 'will_not_be_paid', 'accountsManager')).toMatchObject({ ok: true });
    expect(await page(lost)).toEqual({ open: 0, state: 'written_off', parts: [0, 0, 5] });
  });

  it('says nothing of the kind when it is reversed, a draft or settled outside', async () => {
    const bill = await billOf(100);
    expect(await both.office.press(of.bill, side === 'sales' ? 'erp_reverse_sales_bill' : 'erp_reverse_purchase_bill', bill, 'accountsManager')).toMatchObject({ ok: true });
    expect(await page(bill)).toEqual({ open: null, state: null, parts: [0, 0, 0] });
    const [reversal] = await both.office.rows(of.bill, { reverses: bill });
    expect(await settledWith(bill)).toEqual([[reversal.bill_number, -100]]);
    const draft = side === 'sales' ? await both.office.draftSalesBill({ with: of.with, lines: [{ price: 100 }] }) : await both.office.draftPurchaseBill({ with: of.with, lines: [{ price: 100 }] });
    expect(await page(draft.id)).toEqual({ open: null, state: null, parts: undefined });
  });

  it('has a button that makes one draft of what is open, less what another draft has, and not a second one', async () => {
    const bill = await billOf(100);
    await desk().paid({ with: of.with, amount: 25, lines: [{ for: bill, amount: 25 }] });
    const answer = await press(bill);
    expect(answer).toMatchObject({ ok: true });
    const [draft] = await both.office.rows(of.payment, { id: answer.data.id });
    expect(draft).toMatchObject({ payment_number: answer.data.number, status: 'draft', kind: of.kind, [of.party]: both.office.idOf(of.with), currency: 'USD', money_account: both.office.idOf('Bank') });
    expect(Number(draft.amount)).toBe(75);
    const lines = await both.office.rows(`${of.payment}_line`, { [of.payment.slice(4)]: draft.id });
    expect(lines.map((line) => [line[of.item], Number(line.amount)])).toEqual([[await desk().itemOf(bill), 75]]);
    // Nothing is paid by it yet.
    expect(await page(bill)).toMatchObject({ open: 75, state: 'partly_paid' });
    expect(await press(bill)).toMatchObject({ status: 409, code: 'NO_PAYMENT_MADE', message: expect.stringContaining(answer.data.number) });
    expect(await desk().postPayment(draft.id)).toMatchObject({ ok: true });
    expect(await page(bill)).toMatchObject({ open: 0, state: 'paid' });
    expect(await press(bill)).toMatchObject({ ok: false });
    expect(await both.office.rows(of.payment)).toHaveLength(2);
  });

  it('has no such button for a credit, and none for who may not pay', async () => {
    const [bill, credit] = [await billOf(100), await billOf(100, { kind: 'credit' })];
    expect(await press(credit)).toMatchObject({ ok: false });
    expect(await press(bill, side === 'sales' ? 'sales' : 'purchasing')).toMatchObject({ status: 403 });
    expect(await both.office.rows(of.payment)).toHaveLength(0);
  });
});

it('names the deposit that Post took for an order', async () => {
  const { bought, office } = both;
  const order = await bought.bought({ lines: [{ item: 'DESK', quantity: 10, price: 100 }] });
  await bought.came(order.lines[0], 10);
  const desk = till(office, 'purchase');
  const deposit = await desk.paid({ with: 'MILL', amount: 400, lines: [{ order: order.id, amount: 400 }] });
  const bill = await bought.billed(order);
  const [item] = await office.rows('erp_payable', { source_record: bill.id });
  expect([Number(item.open_amount), item.payment_state, Number(item.paid_amount)]).toEqual([600, 'partly_paid', 400]);
  const [entry] = await desk.settledOn(bill.id);
  expect((await office.rows('erp_payable', { id: entry.settled_with }))[0]).toMatchObject({ kind: 'deposit', source_record: deposit.id });
  await desk.addsUp();
});

it('warns when it pays for goods that have not come', async () => {
  const { bought, office } = both;
  const { bill } = await bought.supplied(10, { came: 7 });
  const answer = await office.press('erp_purchase_bill', 'erp_pay_purchase_bill', bill.id, 'accounts', { money_account: office.idOf('Bank') });
  expect(answer).toMatchObject({ ok: true, data: { outcome: 'not_here', not_here: expect.stringContaining('3 DESK') } });
});
