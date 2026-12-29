import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day, type Role } from '../../fixtures/stock-company';
import { reserveAhead } from '../../orders/reserving/settings';
import { lateAtConfirm } from '../../../src/logic/orders/confirm-order';
import app from '../objectstack.config';
import { openCredit, type CreditOffice } from './acts';

type Row = Record<string, any>;
/** What Sales may do, but for seeing what customers owe: as a company makes it on the screen. */
const withoutCredit = () => {
  const sales = ((app as Row).permissions as Row[]).find(({ name }) => name === 'erp_sales')!;
  return { ...sales, name: 'own_sales', label: 'Own Sales', isDefault: false, systemPermissions: sales.systemPermissions.filter((may: string) => may !== 'erp_see_credit') };
};

/** Rule 85a of docs/stages/03/design.md: Confirm says what the customer has overdue, and the page of the draft says it before. */
describe('A customer who is late in paying', () => {
  let office: CreditOffice;
  let desk: CreditOffice['desk'];
  let seller: Role;
  beforeAll(async () => {
    office = await openCredit({ ...(app as Row), permissions: [...(app as Row).permissions, withoutCredit()] } as unknown as Parameters<typeof openCredit>[0]);
    ({ desk } = office);
    seller = 'seller@example.com' as Role;
    (office.tokens as Row)[seller] = await office.stack.signUp(seller);
    const [{ id: user_id }] = await office.rows('sys_user', { email: seller });
    await office.stack.seed('sys_user_permission_set', [{ user_id, permission_set: 'own_sales' }]);
  });
  afterAll(() => office?.close());
  beforeEach(() => office.start());

  const draft = (customer = 'NORTH', others: Row = {}) => office.draftOrder('sales', { with: customer, lines: [{ item: 'DESK', quantity: 30, price: 100 }], ...others } as never);
  /** What the page of the order shows, which asks for the row of this order as the console does. */
  const shown = async ({ id }: { id: string }, by: Role = 'sales') => {
    const { status, data } = await office.call(by, 'GET', `/data/erp_late_customer?$top=1&$filter=${encodeURIComponent(JSON.stringify([['sales_order', '=', id]]))}`);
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
      // ⛔ The 404 is a gap of the platform (objectstack#46075): it takes Confirm away from whoever may not read the approval of credit, which the button reads. Once that is repaired, they confirm here.
      expect((await office.act('sales', 'confirm', order, {}, seller)).status).toBe(404);
      // So what the button does for them is asked of its code: it does not even look.
      const looks = { api: { object: () => { throw new Error('It looked.'); } }, timezone: 'UTC', text: async () => '' };
      const asks = (...systemPermissions: string[]) => lateAtConfirm({ ...looks, user: { id: 'somebody', systemPermissions } } as unknown as Parameters<typeof lateAtConfirm>[0], office.idOf('SOUTH'));
      expect(await asks('erp_keep_sales_orders')).toBeNull();
      await expect(asks('erp_keep_sales_orders', 'erp_see_credit')).rejects.toThrow('It looked.');
    });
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

  it('lines that wait for their day are named beside it', async () => {
    await reserveAhead(office, 30);
    await desk.owes({ amount: 10, date: day(-9), due: day(-3) });
    const order = await draft('NORTH', { lines: [{ item: 'DESK', quantity: 1, price: 1, promised_on: day(90) }] });
    expect(await confirm(order)).toEqual({ outcome: 'later_and_late', lines: '1', days: '30', late: '10.00 USD overdue, the longest for 3 days.' });
    await reserveAhead(office, null);
  });
});
