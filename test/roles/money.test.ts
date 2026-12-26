import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import config from '../fixtures/config';
import { day, PERMISSION_SETS } from '../fixtures/stock-company';
import { openBilling } from '../money/bills/acts';
import { billingFromSuppliers } from '../money/bills/supplier-acts';
import { crediting } from '../money/credits/acts';
import { till } from '../money/till';
import { withAdministrators, type Person } from './orders-people';

const open = async () => {
  const office = await openBilling();
  return withAdministrators({ ...office, ...crediting(office), desk: till(office), payables: till(office, 'purchase'), buying: billingFromSuppliers(office) });
};
type Office = Awaited<ReturnType<typeof open>>;

/** Every row of docs/stages/03/examples.md but those about average costs, margins and closing the accounts, which are built with them. Every object: matrix.test.ts. Every button: test/money/buttons.test.ts. */
describe('EX-03-77 The role table', () => {
  let office: Office;
  let order: { id: string; number: string; lines: string[] };
  let owed: { id: string };
  beforeAll(async () => {
    office = await open();
    await office.empty();
    const vat = await office.rate(20);
    order = await office.ordered({ lines: [{ item: 'DESK', quantity: 2, price: 180, tax: vat }] });
    await office.delivered(order.lines[0], 2);
    const bought = await office.buying.bought({ lines: [{ item: 'DESK', quantity: 2, price: 100 }] });
    await office.buying.came(bought.lines[0], 2);
    owed = await office.buying.billed(bought);
    await office.desk.owes({ amount: 25 });
  });
  afterAll(() => office?.close());
  const found = async (person: Person, object: string) => (await office.ask(person, 'GET', object)).data?.records?.length ?? 0;
  const refused = { ok: false, status: 403 };

  it("Sales reads NORTH's open items, makes no bill, and does not read what the company owes MILL", async () => {
    expect([await found('sales', 'erp_receivable'), await found('sales', 'erp_payable')]).toEqual([1, 0]);
    expect(await office.bill(order, 'sales')).toMatchObject(refused);
    expect(await office.ask('sales', 'POST', 'erp_sales_bill', { customer: office.idOf('NORTH') })).toMatchObject(refused);
    expect(await office.rows('erp_sales_bill', { status: 'draft' })).toEqual([]);
  });

  it("Purchasing reads MILL's bill, accepts what is dearer on it, and does not post it", async () => {
    expect((await office.ask('purchasing', 'GET', `erp_purchase_bill/${owed.id}`)).ok).toBe(true);
    const more = await office.buying.bought({ lines: [{ item: 'DESK', quantity: 1, price: 100 }] });
    await office.buying.came(more.lines[0], 1);
    const [draft] = await office.buying.made(office.buying.bill(more));
    const [line] = await office.buying.billLines(draft);
    expect(await office.buying.editBillLine(line.id, { price: 120 })).toMatchObject({ ok: true });
    await office.buying.withPaper(draft);
    expect(await office.buying.accept(draft, 'purchasing')).toMatchObject({ ok: true });
    expect(await office.buying.postBill(draft, 'purchasing')).toMatchObject(refused);
    expect((await office.buying.head(draft)).status).toBe('draft');
    expect(await office.buying.postBill(draft)).toMatchObject({ ok: true });
  });

  it("Accounts makes and posts NORTH's bill and a payment, reverses neither, and posts no opening bill", async () => {
    const [draft] = await office.made(office.bill(order, 'accounts'));
    expect(await office.postBill(draft)).toMatchObject({ ok: true });
    const payment = await office.desk.draftPayment({ amount: 432 });
    expect(await office.desk.postPayment(payment.id)).toMatchObject({ ok: true });
    expect(await office.reverseBill(draft, undefined, 'accounts')).toMatchObject(refused);
    expect(await office.desk.reversePayment(payment.id, {}, 'accounts')).toMatchObject(refused);
    const opening = await office.draftSalesBill({ kind: 'opening', opening_amount: 5, bill_date: day(-1), due_date: day() });
    expect(await office.postBill(opening)).toMatchObject({ ok: false });
    expect((await office.head(opening)).status).toBe('draft');

    expect(await office.reverseBill(draft, undefined, 'accountsManager')).toMatchObject({ ok: true });
    expect(await office.desk.reversePayment(payment.id, {}, 'accountsManager')).toMatchObject({ ok: true });
    expect(await office.postBill(opening, 'accountsManager')).toMatchObject({ ok: true });
  });

  it('Accounts bills what was sold without an order, opens NORTH, and does not change its credit limit', async () => {
    await office.desks(1);
    const movement = await office.issue('MAIN', [{ item: 'DESK', quantity: 1 }], { customer: office.idOf('NORTH') });
    expect(await office.made(office.billGoods(movement, 'accounts'))).toHaveLength(1);
    const north = `erp_customer/${office.idOf('NORTH')}`;
    expect((await office.ask('accounts', 'GET', north)).ok).toBe(true);
    await office.ask('accounts', 'PATCH', north, { credit_limit: 900 });
    expect((await office.rows('erp_customer', { code: 'NORTH' }))[0].credit_limit ?? null).toBeNull();
  });

  it("a stock clerk opens no bill, and does not see the total of NORTH's order", async () => {
    const [bill] = await office.rows('erp_sales_bill');
    expect((await office.ask('clerk', 'GET', `erp_sales_bill/${bill.id}`)).ok).toBe(false);
    const { ok, data } = await office.ask('clerk', 'GET', `erp_sales_order/${order.id}`);
    expect(ok).toBe(true);
    expect(Object.keys(data.record).filter((field) => /total|net|tax|amount/.test(field))).toEqual([]);
  });

  it('whoever administers changes neither what is open nor what is billed', async () => {
    const [item] = await office.rows('erp_receivable', { kind: 'bill' });
    for (const person of ['administrator', 'installer', 'accountsManager'] as const) {
      await office.ask(person, 'PATCH', `erp_receivable/${item.id}`, { open_amount: 1 });
      await office.ask(person, 'PATCH', `erp_sales_order_line/${order.lines[0]}`, { billed_quantity: 99 });
    }
    expect((await office.rows('erp_receivable', { id: item.id }))[0].open_amount).toEqual(item.open_amount);
    expect(await office.progress(order.lines[0])).toEqual({ billed: 0, to_bill: 2 });
  });
});

describe('No list and no page shows an amount to somebody who may not read it', () => {
  // Each is an amount that stands nowhere else.
  const SOLD = 7431.17;
  const BOUGHT = 6127.39;
  const RECEIVED = 5219.63;
  const PAID = 4817.53;
  /** The design: Sales reads what customers owe and paid, Purchasing what suppliers are owed and were paid, Accounts and whoever administers all of it. */
  const READS: Partial<Record<Person, number[]>> = {
    sales: [SOLD, RECEIVED], purchasing: [BOUGHT, PAID], accounts: [SOLD, BOUGHT, RECEIVED, PAID], accountsManager: [SOLD, BOUGHT, RECEIVED, PAID],
    administrator: [SOLD, BOUGHT, RECEIVED, PAID], installer: [SOLD, BOUGHT, RECEIVED, PAID],
  };
  const OBJECTS = config.objects!.map(({ name }) => name).filter((name) => name.startsWith('erp_'));
  let office: Office;
  beforeAll(async () => {
    office = await open();
    await office.empty();
    await office.desk.owes({ amount: SOLD });
    await office.desk.paid({ amount: RECEIVED });
    await office.buying.posted(await office.draftPurchaseBill({ lines: [{ price: BOUGHT }] }));
    await office.payables.paid({ amount: PAID });
    for (const side of ['customer', 'supplier']) expect(await office.press(`erp_${side}`, `erp_${side}_statement`, office.idOf(side === 'customer' ? 'NORTH' : 'MILL'), 'accounts')).toMatchObject({ ok: true });
  });
  afterAll(() => office?.close());

  const PEOPLE = [...Object.keys(PERMISSION_SETS), 'administrator', 'installer'] as Person[];
  it.each(PEOPLE)('%s', async (person) => {
    const seen = new Set<number>();
    const look = (text: string) => { for (const amount of [SOLD, BOUGHT, RECEIVED, PAID]) if (text.includes(String(amount))) seen.add(amount); };
    for (const object of OBJECTS) look((await office.words(person, 'GET', `/data/${object}?limit=200`)).text);
    for (const [side, code] of [['customer', 'NORTH'], ['supplier', 'MILL']] as const) {
      const id = office.idOf(code);
      look((await office.words(person, 'GET', `/data/erp_${side}/${id}`)).text);
      look((await office.words(person, 'POST', `/actions/erp_${side}/erp_${side}_open/${id}`, { params: {} })).text);
    }
    for (const [object, name] of [['erp_receivable', 'erp_ageing_of_receivables'], ['erp_payable', 'erp_ageing_of_payables']]) look((await office.words(person, 'POST', `/actions/${object}/${name}`, { params: {} })).text);
    expect([...seen].sort()).toEqual([...(READS[person] ?? [])].sort());
  });
});
