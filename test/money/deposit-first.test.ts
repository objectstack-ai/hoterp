import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Role } from '../fixtures/stock-company';
import { openCredit, type CreditOffice } from './credit/acts';

/** Rule 61a of docs/stages/03/design.md: goods wait for the deposit of their order. */
describe('Deliver only after the deposit', () => {
  let office: CreditOffice;
  let tax: string | undefined;
  beforeAll(async () => {
    office = await openCredit();
  });
  afterAll(() => office?.close());
  beforeEach(async () => {
    await office.start();
    tax = undefined;
    await ask(true);
  });
  afterEach(() => office.desk.addsUp());

  const settings = async () => (await office.rows('erp_settings'))[0]?.id ?? (await office.stack.seed('erp_settings', [{ key: 'settings' }]))[0].id;
  const ask = async (deliver_after_deposit: boolean) => office.write('erp_settings', { id: await settings(), deliver_after_deposit });
  const ORDER = 'erp_sales_order';
  type Order = { id: string; number: string; lines: string[] };
  const POSTED = { ok: true };
  const REFUSED = { ok: false, status: 409, code: 'DEPOSIT_NOT_IN' };
  /** 10 DESK, 2,160.00 with tax, deposit 648.00: the order of EX-03-29. All of them are in stock. */
  const ordered = async (deposit_percent: number | null = 30): Promise<Order> => {
    tax ??= await office.rate(20);
    await office.desks(20);
    return office.ordered({ deposit_percent, lines: [{ item: 'DESK', quantity: 10, price: 180, tax }] }) as Promise<Order>;
  };
  const deliver = (order: Order, quantity: number) => office.tried('sales', { with: 'NORTH', lines: [{ for: order.lines[0], quantity }] });
  const letThrough = ({ id }: Order, by: Role = 'accountsManager') => office.press(ORDER, 'erp_deliver_without_deposit', id, by);
  const askAgain = ({ id }: Order, by: Role = 'accountsManager') => office.press(ORDER, 'erp_ask_for_deposit_again', id, by);
  /** What the page of the order shows, which asks for the row of this order as the console does. */
  const missing = async ({ id }: Order, by: Role = 'accounts') => {
    const { status, data } = await office.call(by, 'GET', `/data/erp_order_deposit?$top=1&$filter=${encodeURIComponent(JSON.stringify([['sales_order', '=', id]]))}`);
    if (status === 403) return 'not for them';
    expect([status, data.records?.length], JSON.stringify(data)).toEqual([200, 1]);
    return (data.records[0] as Record<string, unknown>).missing;
  };
  const pays = (order: Order, amount: number) => office.desk.paid({ amount, lines: [{ order: order.id, amount }] });
  const again = async (order: Order, quantity: number) => {
    await office.did('sales', 'reopen', order);
    await office.edit('sales', order.lines[0], { quantity });
    await office.did('sales', 'confirm', order);
  };
  const head = async ({ id }: Order) => (await office.rows(ORDER, { id }))[0];

  it('EX-03-266 no delivery before the deposit', async () => {
    const order = await ordered();
    const first = await deliver(order, 4);
    expect(first).toMatchObject(REFUSED);
    expect(first.message).toContain(`the deposit is not in yet for ${order.number}. The accounts manager can let an order through`);
    expect(first.message).not.toMatch(/648|2,?160|USD/);
    await office.desk.paid({ amount: 700 });
    expect(await deliver(order, 4)).toMatchObject(REFUSED);
    await pays(order, 600);
    expect(await deliver(order, 4)).toMatchObject(REFUSED);
    expect(await missing(order)).toBe(48);
    await pays(order, 48);
    expect(await missing(order)).toBe(0);
    expect(await deliver(order, 4)).toMatchObject(POSTED);
    const bill = await office.billed(order);
    expect((await office.rows('erp_receivable', { source_record: bill.id })).map(({ open_amount }) => Number(open_amount))).toEqual([216]);
    expect(await missing(order)).toBe(0);
    expect(await deliver(order, 6)).toMatchObject(POSTED);
  });

  it('EX-03-266 in another case the first payment is reversed after the first delivery', async () => {
    const order = await ordered();
    const first = await pays(order, 600);
    await pays(order, 48);
    const four = await office.moved('sales', { with: 'NORTH', lines: [{ for: order.lines[0], quantity: 4 }] });
    expect(await office.desk.reversePayment(first.id)).toMatchObject(POSTED);
    await office.billed(order);
    expect(await missing(order)).toBe(600);
    expect(await deliver(order, 6)).toMatchObject(REFUSED);
    expect(await office.triedBack('sales', four, office.some(four, 1))).toMatchObject(POSTED);
  });

  it('EX-03-267 let through without the deposit', async () => {
    const order = await ordered();
    for (const role of ['sales', 'accounts', 'clerk'] as const) for (const press of [letThrough, askAgain]) expect([role, (await press(order, role)).ok]).toEqual([role, false]);
    expect(await letThrough(order)).toMatchObject(POSTED);
    expect(await head(order)).toMatchObject({ deposit_waived_by: expect.any(String), deposit_waived_at: expect.anything() });
    expect(Number((await head(order)).deposit_waived_amount)).toBe(648);
    expect(await deliver(order, 4)).toMatchObject(POSTED);
    await again(order, 8);
    expect(await deliver(order, 2)).toMatchObject(POSTED);
    await again(order, 12);
    expect(await head(order)).toMatchObject({ deposit_waived_amount: null, deposit_waived_by: null, deposit_waived_at: null });
    expect(await deliver(order, 2)).toMatchObject(REFUSED);
    expect(await letThrough(order)).toMatchObject(POSTED);
    expect(await deliver(order, 2)).toMatchObject(POSTED);
    expect(await askAgain(order)).toMatchObject(POSTED);
    expect(await deliver(order, 2)).toMatchObject(REFUSED);
    expect(await askAgain(order)).toMatchObject({ ok: false, code: 'DEPOSIT_NOT_WAIVED' });
  });

  it('money that was paid back or written off does not count, and what a bill has used does', async () => {
    const order = await ordered();
    const deposit = await pays(order, 648);
    expect(await missing(order)).toBe(0);
    expect(await office.desk.writeOff([deposit.id], 'small_difference', 'accountsManager', 8)).toMatchObject(POSTED);
    expect(await missing(order)).toBe(8);
    await office.desk.paid({ kind: 'paid_back', amount: 40, lines: [{ for: deposit.id, amount: 40 }] });
    expect(await missing(order)).toBe(48);
    // Matched by hand with a bill of another order: that is not a bill of this one.
    const other = await office.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 1, price: 100 }] }) as Order;
    expect(await deliver(other, 1)).toMatchObject(POSTED);
    const bill = await office.billed(other);
    expect(await office.desk.match([bill.id, deposit.id])).toMatchObject(POSTED);
    expect(await missing(order)).toBe(148);
    expect(await deliver(order, 1)).toMatchObject(REFUSED);
  });

  it('nobody is asked while the switch is off, and the button says so', async () => {
    const order = await ordered();
    await ask(false);
    const off = await letThrough(order);
    expect(off).toMatchObject({ ok: false, code: 'NO_DEPOSIT_TO_WAIVE' });
    expect(off.message).toContain('Goods do not wait for deposits');
    // The page says what is missing all the same.
    expect(await missing(order)).toBe(648);
    expect(await deliver(order, 4)).toMatchObject(POSTED);
    await ask(true);
    // An order that was confirmed before the switch was on is asked at its next delivery.
    expect(await deliver(order, 2)).toMatchObject(REFUSED);
  });

  it('the button writes nothing on an order whose deposit is in, and refuses one that asks for none or is not confirmed', async () => {
    const order = await ordered();
    await pays(order, 648);
    expect(await letThrough(order)).toMatchObject({ ok: true, data: { outcome: 'is_in' } });
    expect((await head(order)).deposit_waived_amount ?? null).toBe(null);
    const none = await ordered(null);
    expect((await letThrough(none)).message).toContain('asks for no deposit');
    expect(await missing(none) ?? null).toBe(null);
    expect(await deliver(none, 1)).toMatchObject(POSTED);
    await office.did('sales', 'reopen', order);
    expect((await letThrough(order)).message).toContain('is not confirmed');
  });

  it('what is missing is for whoever sees what customers owe', async () => {
    const order = await ordered();
    expect(await letThrough(order)).toMatchObject(POSTED);
    for (const [role, sees] of [['sales', true], ['accounts', true], ['accountsManager', true], ['clerk', false], ['manager', false], ['purchasing', false]] as const) {
      const record = ((await office.call(role, 'GET', `/data/${ORDER}/${order.id}`)).data as { record: Record<string, unknown> }).record;
      expect([role, await missing(order, role), record.deposit_waived_amount != null, record.deposit_waived_by != null]).toEqual([role, sees ? 648 : 'not for them', sees, sees]);
    }
    // Nothing is stored, and no list has them.
    expect(await office.rows('erp_order_deposit')).toEqual([]);
    expect((await office.call('accounts', 'GET', '/data/erp_order_deposit')).data).toMatchObject({ records: [] });
  });

  it('the approval of credit does not stand for it, and a copy of the order does not take it', async () => {
    const order = await ordered();
    expect(await office.approve(order)).toMatchObject(POSTED);
    expect(await deliver(order, 1)).toMatchObject(REFUSED);
    expect(await letThrough(order)).toMatchObject(POSTED);
    const { data } = await office.press(ORDER, 'erp_copy_sales_order', order.id, 'sales');
    const [copy] = await office.rows(ORDER, { id: (data as { id: string }).id });
    expect([copy.deposit_percent == null ? null : Number(copy.deposit_percent), copy.deposit_waived_amount ?? null, copy.deposit_waived_by ?? null]).toEqual([30, null, null]);
  });
});
