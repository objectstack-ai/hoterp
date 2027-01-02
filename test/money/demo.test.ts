import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import config from '../../objectstack.config';
import { AccountsHome } from '../../src/dashboards/accounts-home.dashboard';
import { day } from '../fixtures/stock-company';
import { openOrderroom } from '../orders/orderroom';
import { credit } from './credit/credit';

/** What a new installation shows under *Money*. The story behind it is test/mixed/maple-lane-money.ts, and the amounts here are added up from its papers by hand. */
type Entry = { id: string; type: string; children?: Entry[]; objectName?: string; viewName?: string; visible?: { source?: string } | string };
type Rule = { or: Rule[] } | { field: string; operator: string; value: unknown };
const money = config.apps!.flatMap(({ areas }) => areas!).find(({ id }) => id === 'money')!.navigation as Entry[];
/** The lists that are views above one of its pages. */
const VIEWS: Entry[] = Object.entries({ erp_sales_order_line: ['to_credit'], erp_purchase_order_line: ['to_credit', 'not_here'], erp_stock_movement_line: ['bought_to_bill', 'bought_not_here'] })
  .flatMap(([objectName, names]) => names.map((viewName) => ({ id: `${objectName} ${viewName}`, type: 'view', objectName, viewName })));
/** Those of the groups inside it too, and without those that nobody sees. */
const pages = [...money.flatMap((entry) => entry.children ?? [entry]), ...VIEWS].filter(({ visible }) => (typeof visible === 'object' ? visible.source : visible) !== 'false');
/** The rules of a list as the page sends them: one about the order goes below it. */
const sent = (rule: Rule): unknown[] => {
  if ('or' in rule) return ['or', ...rule.or.map(sent)];
  const [field, below] = rule.field.split('.');
  const value = rule.value === '{today}' ? day() : rule.value;
  return below ? [field, '=', { [below]: rule.operator === 'in' ? { $in: value } : value }] : [field, rule.operator, value];
};
const listOf = (object: string, name: string) => config.views!.map(({ listViews }) => listViews?.[name]).find((list) => (list?.data as { object?: string } | undefined)?.object === object) as { filter?: Rule[] } | undefined;

describe('Money at Maple Lane Furniture', () => {
  const staff = { object: 'sys_user', externalId: 'email', records: config.demoStaff!.map(({ name, email }) => ({ name, email })) };
  const open = async () => {
    const office = await openOrderroom({ ...config, data: [staff, ...config.data!] } as typeof config);
    return { ...office, ...credit(office) };
  };
  let office: Awaited<ReturnType<typeof open>>;
  beforeAll(async () => {
    vi.stubEnv('OS_LOCALIZATION_CURRENCY', 'USD'); // as in test/mixed/loaded.test.ts
    office = await open();
  });
  afterAll(async () => {
    await office?.close();
    vi.unstubAllEnvs();
  });

  /** How many records the page lists for Accounts. */
  const listed = async (object: string, view?: string) => {
    const list = view === undefined ? undefined : listOf(object, view);
    if (view !== undefined) expect(list, `${object} ${view}`).toBeDefined();
    const answer = await office.call('accounts', 'GET', `/data/${object}?filter=${encodeURIComponent(JSON.stringify((list?.filter ?? []).map(sent)))}`);
    expect(answer, `${object}: ${answer.message}`).toMatchObject({ ok: true });
    return answer.data.records.length as number;
  };

  it('shows something on every page of the menu and in every list above one, a closed month and its export among them', async () => {
    const empty = [];
    for (const { id, objectName, viewName } of pages) if (objectName && !(await listed(objectName, viewName))) empty.push(id);
    // What the demo company keeps is right, so no difference is there to see.
    expect(empty).toEqual(['nav_money_differences']);
    expect(pages.length).toBeGreaterThan(20);
  });

  it('shows something behind every number of the overview, but for corrections that wait', async () => {
    const zero = [];
    for (const { id, dataset, values, filter } of AccountsHome.widgets.filter(({ type }) => type === 'metric')) {
      const runtimeFilter = JSON.parse(JSON.stringify(filter).replaceAll('{today}', day()));
      const answer = await office.call('accounts', 'POST', '/analytics/dataset/query', { datasetName: dataset, selection: { dimensions: [], measures: values, runtimeFilter } });
      expect(answer, `${id}: ${answer.message}`).toMatchObject({ ok: true });
      if (!Number(answer.data.rows[0]?.[values![0]] ?? 0)) zero.push(id);
    }
    // A correction of a bill or a payment that nobody posted is what these numbers warn of. The one that waits at Maple Lane is an issue of the workshop, not money.
    expect(zero).toEqual(['differences_of_money', 'corrected_sales_bills', 'corrected_purchase_bills', 'corrected_customer_payments', 'corrected_supplier_payments']);
  });

  // The closing was saved with its figures, and the costs that they come from are saved beside it. The job finds nothing to do, and after it the figures are still those of the ledgers.
  it('its closed month says what its ledgers say, and its running month begins where that ended', async () => {
    const [closing] = await office.rows('erp_accounts_closing');
    expect([String(closing!.closed_through).slice(0, 10), closing!.figures.through, closing!.figures.money[0]]).toEqual([day(-31), day(-31), expect.objectContaining({ name: 'Checking Account', received: '640.00', paid: '2652.40' })]);
    const worth = async () => (await office.rows('erp_value_ledger')).filter(({ value_date }) => String(value_date).slice(0, 10) <= day(-31)).reduce((sum, { amount }) => sum + Math.round(Number(amount) * 100), 0) / 100;
    expect((await worth()).toFixed(2)).toBe(closing!.figures.stock.end);
    const running = await office.call('accountsManager', 'POST', '/actions/erp_accounts_closing/erp_running_month', { params: {} });
    expect(running, running.message).toMatchObject({ ok: true, data: { figures: { from: day(-30), stock: { start: closing!.figures.stock.end } } } });
    expect(running.data.figures.stock).not.toHaveProperty('ended_before');
    // The export has the files that Accounts can take, and every bill and payment of the month.
    const [made] = await office.rows('erp_accounting_export');
    expect(made).toMatchObject({ export_number: 'AE-000001', status: 'made' });
    for (const [object, date] of [['erp_sales_bill', 'bill_date'], ['erp_purchase_bill', 'bill_date'], ['erp_customer_payment', 'payment_date'], ['erp_supplier_payment', 'payment_date']] as const)
      for (const row of await office.rows(object))
        expect([row.bill_number ?? row.payment_number, row.accounting_export ?? null]).toEqual([row.bill_number ?? row.payment_number, String(row[date]).slice(0, 10) <= day(-31) && row.kind !== 'opening' && row.status !== 'draft' ? made!.id : null]);
  });

  it.each(['sales', 'purchase'] as const)('its ageing says what the open items add up to: %s', async (side) => {
    const rows = await office.rows(side === 'sales' ? 'erp_receivable' : 'erp_payable');
    const sums: Record<string, number> = {};
    for (const { currency, open_amount } of rows) sums[currency] = Math.round(((sums[currency] ?? 0) + Number(open_amount)) * 100) / 100;
    const said = Object.entries(await office.ageing(side)).filter(([who]) => who.startsWith('sum '));
    expect(Object.fromEntries(said.map(([who, { total }]) => [who.slice(4), total]))).toEqual(Object.fromEntries(Object.entries(sums).filter(([, sum]) => sum)));
  });

  it.each([['erp_sales_bill', 'erp_receivable'], ['erp_purchase_bill', 'erp_payable']])('every posted bill leads to what is open of it: %s', async (object, item) => {
    const items = new Map((await office.rows(item)).map((row) => [row.id, row]));
    const posted = await office.rows(object, { status: 'posted' });
    const states = posted.map((bill) => {
      const open = items.get(bill[item.slice(4)]);
      expect(open, bill.bill_number).toMatchObject({ source_object: object, source_record: bill.id, source_document_number: bill.bill_number });
      expect(Math.abs(Number(open!.amount)), bill.bill_number).toBe(Number(bill.total));
      return open!.payment_state;
    });
    expect(states).toEqual(expect.arrayContaining(['open', 'paid']));
  });

  it('has a supplier whose payments are on hold, with an overdue bill that Pay leaves alone (rule 95a)', async () => {
    const [{ id, code, payments_held_because: why, payments_held_at }, ...others] = await office.rows('erp_supplier', { payments_on_hold: true });
    expect([others.length, code, payments_held_at != null]).toEqual([0, 'S-1007', true]);
    expect(why).toContain('wet');
    const bills = (await office.rows('erp_purchase_bill', { supplier: id, status: 'posted' })).filter(({ due_date }) => String(due_date).slice(0, 10) < day());
    expect(bills.map(({ total }) => Number(total))).toEqual([199.81]);
    const [{ id: money_account }] = await office.rows('erp_money_account');
    const answer = await office.press('erp_purchase_bill', 'erp_pay_purchase_bill', String(bills[0].id), 'accounts', { money_account });
    expect(answer).toMatchObject({ ok: false, status: 409 });
    expect(answer.message).toContain(String(why));
  });

  // The page Try the Demo Company (apps/site/content/readme/try.md) says so to whoever signs in as the accounts manager.
  it('has drafts that can be posted, and a bill that waits until Purchasing accepts what it costs', async () => {
    const draft = async (object: string, more: Record<string, unknown> = {}) => (await office.rows(object, { status: 'draft', ...more }))[0].id as string;
    const post = (object: string, id: string) => office.press(object, `erp_post_${object.slice(4)}`, id, 'accountsManager');
    const [school] = await office.rows('erp_customer', { code: 'C-2009' });
    expect(await post('erp_customer_payment', await draft('erp_customer_payment', { customer: school.id }))).toMatchObject({ ok: true });
    // 3,726.00 for what was delivered, and the cheque for it was taken back.
    expect((await office.rows('erp_receivable', { customer: school.id })).map(({ open_amount }) => Number(open_amount)).filter(Boolean)).toEqual([]);
    const screws = await draft('erp_purchase_bill', { supplier_bill_number: 'FF-47855' });
    // 54.90 on the paper and 50.40 on the order.
    expect(await post('erp_purchase_bill', screws)).toMatchObject({ ok: false, status: 409 });
    expect(await office.press('erp_purchase_bill', 'erp_accept_difference', screws, 'purchasing')).toMatchObject({ ok: true });
    expect(await post('erp_purchase_bill', screws)).toMatchObject({ ok: true });
    expect(await post('erp_sales_bill', await draft('erp_sales_bill'))).toMatchObject({ ok: true });
    // Maple Lane asks for an approval of payments above 500.00 and of bills without goods above 1,000.00: 3,918.00, 749.00, and 1,120.00 with 6 percent tax. The drafts say so before anybody saves them.
    for (const object of ['erp_supplier_payment', 'erp_customer_payment', 'erp_purchase_bill']) {
      const id = await draft(object);
      expect([object, (await office.rows(object, { id }))[0].approval]).toEqual([object, 'needed']);
      expect(await post(object, id), object).toMatchObject({ ok: false, status: 409, code: 'APPROVAL_NEEDED' });
      expect(await office.press(object, `erp_approve_${object.slice(4)}`, id, 'accountsManager', { updated_at: (await office.rows(object, { id }))[0].updated_at }), object).toMatchObject({ ok: true });
      expect(await post(object, id), object).toMatchObject({ ok: true });
    }
  });
});
