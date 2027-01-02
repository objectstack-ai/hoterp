import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day, type Role } from '../../fixtures/stock-company';
import { reserveAhead } from '../../orders/reserving/settings';
import { lateAtConfirm } from '../../../src/logic/orders/confirm-order';
import app from '../objectstack.config';
import type { CreditOffice } from './acts';
import { openWithOwnSellers, personOf } from './own-sellers';

type Row = Record<string, any>;
/** Rule 85a of docs/stages/03/design.md: Confirm says what the customer has overdue, and the page of the draft says it before. */
describe('A customer who is late in paying', () => {
  let office: CreditOffice;
  let desk: CreditOffice['desk'];
  const seller = personOf('own_sales');
  beforeAll(async () => {
    office = await openWithOwnSellers();
    ({ desk } = office);
  });
  afterAll(() => office?.close());
  beforeEach(() => office.start());

  const draft = (customer = 'NORTH', others: Row = {}) => office.draftOrder('sales', { with: customer, lines: [{ item: 'DESK', quantity: 30, price: 100 }], ...others } as never);
  /** What the page of the order shows, which asks for the row of this order as the console does. */
  const asked = ({ id }: { id: string }, by: Role, query = '$top=1') => office.call(by, 'GET', `/data/erp_late_customer?${query}&$filter=${encodeURIComponent(JSON.stringify([['sales_order', '=', id]]))}`);
  const shown = async (order: { id: string }, by: Role = 'sales') => {
    const { status, data } = await asked(order, by);
    if (status === 403) return null;
    expect([status, data.records?.length], JSON.stringify(data)).toEqual([200, 1]);
    return (data.records[0] as Row).late ?? null;
  };
  const confirm = async (order: { id: string }, by: Role = 'sales') => {
    const answer = await office.act('sales', 'confirm', order, {}, by);
    expect(answer, answer.message).toMatchObject({ ok: true });
    return (answer.data ?? null) as Row | null;
  };
  /** The page and Confirm say the same. */
  const says = async (order: { id: string }, late: string | null) => {
    expect(await shown(order)).toBe(late);
    const said = await confirm(order);
    if (late) expect(said).toEqual({ outcome: 'late', late });
    else expect(said?.outcome).toBeUndefined();
  };

  describe('EX-03-274: a customer with overdue bills orders again', () => {
    const LATE = '4000.00 USD overdue, the longest for 75 days.';
    const twoBills = async (first: number, second: number) => {
      await desk.owes({ amount: 3000, date: day(-100), due: day(first) });
      const partly = await desk.owes({ amount: 1500, date: day(-100), due: day(second) });
      await desk.paid({ amount: 500, lines: [{ for: partly, amount: 500 }] });
    };

    it('it is confirmed within the limit, and the page and the answer say what is overdue', async () => {
      await office.setCredit('NORTH', { credit_limit: 10_000 });
      await twoBills(-75, -20);
      const order = await draft();
      await says(order, LATE);
      expect((await office.head('sales', order)).status).toBe('confirmed');
      // The page of a confirmed order says nothing, and that of a reopened one does.
      expect(await shown(order)).toBeNull();
      await office.did('sales', 'reopen', order);
      await says(order, LATE);
    });

    it('without a credit limit it is the same', async () => {
      await twoBills(-75, -20);
      await says(await draft(), LATE);
    });

    it('nothing is said of bills that are due today', async () => {
      await twoBills(0, 0);
      await says(await draft(), null);
    });

    it('when Confirm is refused, only that is said; once the credit is approved, what is overdue', async () => {
      await office.setCredit('NORTH', { credit_limit: 5000 });
      await twoBills(-75, -20);
      const order = await draft();
      const refused = await office.act('sales', 'confirm', order);
      expect(refused).toMatchObject({ ok: false, code: 'CREDIT_NOT_ENOUGH' });
      expect(refused.message).not.toContain('overdue');
      expect(await office.approve(order)).toMatchObject({ ok: true });
      await says(order, LATE);
    });
  });

  describe('EX-03-275: overdue in two currencies, and money nobody has matched', () => {
    let inEuros: string;
    let payment: string;
    const DOLLARS = '800.00 USD overdue, the longest for 10 days.';
    beforeEach(async () => {
      await office.exchange('EUR', 0.8, day(-200));
      await desk.owes({ with: 'SOUTH', amount: 800, date: day(-50), due: day(-10) });
      inEuros = await desk.owes({ with: 'SOUTH', amount: 600, currency: 'EUR', date: day(-50), due: day(-40) });
      ({ id: payment } = await desk.paid({ with: 'SOUTH', amount: 600, currency: 'EUR', account_amount: 750 }));
    });

    it('a line for each currency, and what is not used yet beside its own', async () => {
      await says(await draft('SOUTH', { currency: 'USD' }), `600.00 EUR overdue, the longest for 40 days. Not used yet: 600.00 EUR.\n${DOLLARS}`);
    });

    it('matched, the line in euros is gone', async () => {
      expect(await desk.match([inEuros, payment])).toMatchObject({ ok: true });
      await says(await draft('SOUTH', { currency: 'USD' }), DOLLARS);
    });

    it('whoever may not see what customers owe is told nothing, neither on the page nor by the button', async () => {
      const order = await draft('SOUTH', { currency: 'USD' });
      expect(await shown(order, seller)).toBeNull();
      const said = await confirm(order, seller);
      expect(said?.outcome).toBeUndefined();
      expect(JSON.stringify(said)).not.toContain('overdue');
      // The code does not even look.
      const looks = { api: { object: () => { throw new Error('It looked.'); } }, timezone: 'UTC', text: async () => '' };
      const asks = (...systemPermissions: string[]) => lateAtConfirm({ ...looks, user: { id: 'somebody', systemPermissions } } as unknown as Parameters<typeof lateAtConfirm>[0], office.idOf('SOUTH'));
      expect(await asks('erp_keep_sales_orders')).toBeNull();
      await expect(asks('erp_keep_sales_orders', 'erp_see_credit')).rejects.toThrow('It looked.');
    });
  });

  it('whoever may not see the credit of customers is refused above the limit, and is told no amount', async () => {
    await office.setCredit('NORTH', { credit_limit: 5000 });
    await desk.owes({ amount: 3000 });
    const order = await draft();
    const told = await office.act('sales', 'confirm', order, {}, seller);
    expect(told).toMatchObject({ ok: false, status: 409, code: 'CREDIT_NOT_ENOUGH', message: expect.stringContaining('North would owe more than the credit limit') });
    expect(told.message).not.toMatch(/\d\.\d\d|USD/);
    expect(await office.act('sales', 'confirm', order)).toMatchObject({ ok: false, status: 409, code: 'CREDIT_NOT_ENOUGH', message: expect.stringContaining('North would owe 6000.00 USD, and the credit limit is 5000.00.') });
  });

  it('whoever may not open the order gets no row of it, though they may see what customers owe', async () => {
    await desk.owes({ amount: 10, date: day(-9), due: day(-3) });
    const order = await draft();
    expect(await shown(order)).toBe('10.00 USD overdue, the longest for 3 days.');
    for (const set of ['own_orders', 'no_orders']) {
      expect([403, 404], set).toContain((await office.call(personOf(set), 'GET', `/data/erp_sales_order/${order.id}`)).status);
      const { status, data } = await asked(order, personOf(set));
      expect(status === 403 ? [] : data.records, set).toEqual([]);
    }
  });

  it('every field of its row needs the right to see what customers owe, but for the order itself', () => {
    const { fields } = ((app as Row).objects as Row[]).find(({ name }) => name === 'erp_late_customer')!;
    expect(Object.keys(fields).filter((name) => !fields[name].requiredPermissions?.includes('erp_see_credit'))).toEqual(['sales_order']);
  });

  it('answers the question of the page alone: one row with all its fields', async () => {
    await desk.owes({ amount: 10, date: day(-9), due: day(-3) });
    const order = await draft();
    for (const query of ['$top=2', '$top=1&$select=id,sales_order']) expect((await asked(order, 'sales', query)).data.records, query).toEqual([]);
  });

  it('several orders at once: each customer of a confirmed order once, and none whose order was refused', async () => {
    await desk.owes({ amount: 10, date: day(-9), due: day(-3) });
    await desk.owes({ with: 'SOUTH', amount: 20, date: day(-9), due: day(-4) });
    const [first, second, other] = [await draft(), await draft(), await draft('SOUTH', { currency: 'USD' })];
    await office.setCredit('SOUTH', { on_hold: true });
    const { data } = await office.pressTicked('erp_sales_order', 'erp_confirm_sales_orders', [first.id, second.id, other.id], 'sales');
    expect(data).toMatchObject({ outcome: 'late', late: 'North: 10.00 USD overdue, the longest for 3 days.', failed: [{ id: other.id }] });
    expect(data.succeeded.sort()).toEqual([first.id, second.id].sort());
  });

  it('a draft of such a customer is deleted as any other', async () => {
    await desk.owes({ amount: 10, date: day(-9), due: day(-3) });
    const { id } = await draft();
    const answer = await office.call('sales', 'DELETE', `/data/erp_sales_order/${id}`);
    expect(answer.status, JSON.stringify(answer.data)).toBe(200);
    expect(await office.rows('erp_sales_order', { id })).toEqual([]);
  });

  it('money that is not used yet is no reason to say something', async () => {
    await desk.paid({ amount: 50 });
    await desk.owes({ amount: 100, due: day(5) });
    await says(await draft(), null);
  });

  it('money that was paid back has no due date: it is overdue from its own day on', async () => {
    await desk.paid({ amount: 50, kind: 'paid_back', date: day(-7) });
    await says(await draft(), '50.00 USD overdue, the longest for 7 days.');
  });

  it('goes by the day of the company, not of the server', async () => {
    const ahead = new Date().getUTCHours() >= 10;
    const zone = (timezone: string) => office.stack.raw('/api/settings/localization', {
      method: 'PUT', headers: { 'content-type': 'application/json', authorization: `Bearer ${adminToken}` }, body: JSON.stringify({ timezone }),
    });
    await desk.owes({ amount: 10, date: day(-9), due: day(ahead ? 0 : -1) });
    const adminToken = await office.stack.signIn();
    expect((await zone(ahead ? 'Pacific/Kiritimati' : 'Etc/GMT+12')).status).toBe(200);
    try {
      expect(await shown(await draft())).toBe(ahead ? '10.00 USD overdue, the longest for 1 days.' : null);
    } finally {
      await zone('UTC');
    }
  });

  it('is said in the language of whoever reads it, whatever the language of the company is', async () => {
    await desk.owes({ amount: 10, date: day(-9), due: day(-3) });
    const said = { en: '10.00 USD overdue, the longest for 3 days.', 'zh-CN': '逾期 10.00 USD，最长已逾期 3 天。' };
    const admin = await office.stack.signIn();
    const company = (locale: string) => office.stack.raw('/api/settings/localization', {
      method: 'PUT', headers: { 'content-type': 'application/json', authorization: `Bearer ${admin}` }, body: JSON.stringify({ locale }),
    });
    const token = office.tokens.sales;
    const ask = async (language: string, path: string, body?: object) => {
      const answer = await office.stack.raw(`/api/v1${path}`, {
        method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'accept-language': language, authorization: `Bearer ${token}` }, ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return JSON.stringify(await answer.json());
    };
    try {
      for (const locale of ['en', 'zh-CN']) {
        expect((await company(locale)).status).toBe(200);
        for (const [language, late] of Object.entries(said)) {
          const { id } = await draft();
          expect(await ask(language, `/data/erp_late_customer?$top=1&$filter=${encodeURIComponent(JSON.stringify([['sales_order', '=', id]]))}`), `the page for ${language} in ${locale}`).toContain(late);
          expect(await ask(language, `/actions/erp_sales_order/erp_confirm_sales_order/${id}`, { params: {} }), `Confirm for ${language} in ${locale}`).toContain(late);
        }
      }
    } finally {
      await company('en');
    }
  });

  it('lines that wait for their day are named beside it', async () => {
    await reserveAhead(office, 30);
    await desk.owes({ amount: 10, date: day(-9), due: day(-3) });
    const order = await draft('NORTH', { lines: [{ item: 'DESK', quantity: 1, price: 1, promised_on: day(90) }] });
    expect(await confirm(order)).toEqual({ outcome: 'later_and_late', lines: '1', days: '30', late: '10.00 USD overdue, the longest for 3 days.' });
    await reserveAhead(office, null);
  });
});
