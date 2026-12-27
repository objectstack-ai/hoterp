import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AccountsHome } from '../../src/dashboards/accounts-home.dashboard';
import { billingFromSuppliers } from './bills/supplier-acts';
import { crediting } from './credits/acts';
import { goods } from '../orders/goods/acts';
import { returning } from '../orders/returns/acts';
import { confirming } from '../orders/confirming/acts';
import { billing } from './bills/acts';
import { openAccountsOffice } from './accounts-office';
import { till } from './till';
import config from '../fixtures/config';
import { day } from '../fixtures/stock-company';

/** The numbers of *Accounts Overview*, asked for as the page asks: docs/stages/03/design.md, *Screens*. That they are on the page: test/browser/accountants-day.spec.ts. */
const open = async () => {
  const office = await openAccountsOffice();
  const { delivered: _, ...moving } = goods(office);
  const selling = { ...office, ...billing(office), ...moving, ...returning({ ...office, ...moving }) };
  return { ...selling, ...crediting(selling), did: confirming(office).did, desk: till(office), payables: till(office, 'purchase'), buying: billingFromSuppliers(office) };
};
const TILES = AccountsHome.widgets.filter(({ type }) => type === 'metric');
const NOTHING = Object.fromEntries(TILES.map(({ id }) => [id, 0]));

describe('Accounts Overview', () => {
  let office: Awaited<ReturnType<typeof open>>;
  beforeAll(async () => {
    office = await open();
  });
  afterAll(() => office?.close());
  beforeEach(() => office.empty());

  /** What each number says, without those that are zero. */
  const counted = async () => {
    const found = await Promise.all(TILES.map(async ({ id, dataset, values, filter }) => {
      // The page writes the day into the filter before it asks.
      const runtimeFilter = JSON.parse(JSON.stringify(filter).replaceAll('{today}', day()));
      const answer = await office.call('accounts', 'POST', '/analytics/dataset/query', { datasetName: dataset, selection: { dimensions: [], measures: values, runtimeFilter } });
      expect(answer, `${id}: ${answer.message}`).toMatchObject({ ok: true });
      return [id, Number(answer.data.rows[0]?.[values![0]] ?? 0)];
    }));
    return Object.fromEntries(found.filter(([, number]) => number !== 0));
  };

  it('every number is about something else', () => {
    expect(new Set(TILES.map(({ dataset, filter }) => JSON.stringify([dataset, filter]))).size).toBe(TILES.length);
    expect(Object.keys(NOTHING)).toHaveLength(15);
  });

  it('goods that were sold: to bill, a draft, and overdue once it is posted', async () => {
    expect(await counted()).toEqual({});
    const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 10, price: 180 }] });
    await office.delivered(order.lines[0], 4);
    expect(await counted()).toEqual({ sales_lines_to_bill: 1 });
    const [draft] = await office.made(office.bill(order));
    expect(await counted()).toMatchObject({ sales_bills_drafts: 1 });
    expect(await office.editBill(draft, { bill_date: day(), due_date: day() })).toMatchObject({ ok: true });
    await office.posted(draft);
    expect(await counted()).toEqual({});
    await office.desk.owes({ amount: 5, date: day(-3), due: day(-1) });
    expect(await counted()).toEqual({ receivables_overdue: 1 });
  });

  it('goods that were bought: not billed yet, and a draft', async () => {
    const order = await office.buying.bought({ lines: [{ item: 'DESK', quantity: 10, price: 100 }] });
    await office.buying.came(order.lines[0], 10);
    expect(await counted()).toEqual({ purchase_lines_to_bill: 1 });
    const [draft] = await office.buying.made(office.buying.bill(order));
    expect(await counted()).toMatchObject({ purchase_bills_drafts: 1 });
    await office.buying.posted(draft);
    expect(await counted()).toEqual({});
  });

  it('drafts that need an approval, once Settings asks for one (rule 95)', async () => {
    const [{ id: settings }] = await office.stack.seed('erp_settings', [{ key: 'settings' }]);
    const above = (amount: number | null) => office.write('erp_settings', { id: settings, approve_payments_above: amount, approve_bills_above: amount });
    const drafts = async () => {
      await office.payables.draftPayment({ amount: 500 });
      await office.desk.draftPayment({ kind: 'paid_back', amount: 500 });
      await office.draftPurchaseBill({ lines: [{ price: 500 }] });
    };
    await drafts();
    const waiting = { supplier_payments_drafts: 1, customer_payments_drafts: 1, purchase_bills_drafts: 1 };
    expect(await counted()).toEqual(waiting);
    await above(499.99);
    await drafts();
    expect(await counted()).toEqual({ supplier_payments_drafts: 2, customer_payments_drafts: 2, purchase_bills_drafts: 2, supplier_payments_to_approve: 1, customer_payments_to_approve: 1, purchase_bills_to_approve: 1 });
    await above(null);
  });

  it('EX-03-12: goods that were sold without an order', async () => {
    await office.desks(2);
    const movement = await office.issue('MAIN', [{ item: 'DESK', quantity: 2 }], { customer: office.idOf('NORTH') });
    expect(await counted()).toEqual({ sold_lines_to_bill: 1 });
    const [draft] = await office.made(office.billGoods(movement));
    const [line] = await office.billLines(draft);
    expect(await office.editBillLine(line.id, { price: 190 })).toMatchObject({ ok: true });
    await office.posted(draft);
    expect(await counted()).toEqual({});
  });

  it('goods that were bought without an order', async () => {
    await office.receive('MAIN', [{ item: 'DESK', quantity: 2 }], { supplier: office.idOf('MILL') });
    expect(await counted()).toEqual({ bought_lines_to_bill: 1 });
  });

  it('payments that are drafts', async () => {
    await office.desk.draftPayment({ amount: 5 });
    await office.payables.draftPayment({ amount: 5 });
    expect(await counted()).toEqual({ customer_payments_drafts: 1, supplier_payments_drafts: 1 });
  });

  describe('a deposit that is left over (rule 67)', () => {
    /** The list that the number opens, by its own filter. */
    const view = (object: string) => config.views!.map(({ listViews }) => listViews?.deposits_left).find((list) => (list?.data as { object?: string } | undefined)?.object === object)!;
    /** The rules of a list as the page sends them: one about the order goes below it. */
    type Rule = { or: Rule[] } | { field: string; operator: string; value: unknown };
    const sent = (rule: Rule): unknown[] => {
      if ('or' in rule) return ['or', ...rule.or.map(sent)];
      const [field, below] = rule.field.split('.');
      return below ? [field, '=', { [below]: rule.operator === 'in' ? { $in: rule.value } : rule.value }] : [field, rule.operator, rule.value];
    };
    const listed = async (object: 'erp_receivable' | 'erp_payable') => {
      const answer = await office.call('accounts', 'GET', `/data/${object}?filter=${encodeURIComponent(JSON.stringify((view(object).filter as Rule[]).map(sent)))}`);
      expect(answer, answer.message).toMatchObject({ ok: true });
      return (answer.data.records as { open_amount: number }[]).map(({ open_amount }) => Number(open_amount));
    };

    it('EX-03-31: of an order that is cancelled, until it is given back', async () => {
      const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 10, price: 180 }] });
      const paid = await office.desk.paid({ amount: 648, lines: [{ order: order.id, amount: 648 }] });
      expect([await counted(), await listed('erp_receivable')]).toEqual([{}, []]);
      await office.did('sales', 'cancel', order);
      expect([await counted(), await listed('erp_receivable')]).toEqual([{ deposits_to_give_back: 1 }, [-648]]);
      await office.desk.paid({ amount: 648, kind: 'paid_back', lines: [{ for: paid.id, amount: 648 }] });
      expect([await counted(), await listed('erp_receivable')]).toEqual([{}, []]);
    });

    it('EX-03-30: of an order that is delivered and billed in full, when more was paid than it came to', async () => {
      const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 10, price: 180 }] });
      await office.desk.paid({ amount: 2000, lines: [{ order: order.id, amount: 2000 }] });
      await office.delivered(order.lines[0], 4);
      await office.billed(order);
      expect(await listed('erp_receivable')).toEqual([]);
      await office.delivered(order.lines[0], 6);
      // Delivered, and there is still a bill that can use it.
      expect([await counted(), await listed('erp_receivable')]).toEqual([{ sales_lines_to_bill: 1 }, []]);
      await office.billed(order);
      expect([await counted(), await listed('erp_receivable')]).toEqual([{ deposits_to_give_back: 1 }, [-200]]);
    });

    it('of a purchase order that is closed', async () => {
      const order = await office.buying.bought({ lines: [{ item: 'DESK', quantity: 10, price: 100 }] });
      await office.payables.paid({ amount: 300, lines: [{ order: order.id, amount: 300 }] });
      expect([await counted(), await listed('erp_payable')]).toEqual([{}, []]);
      await office.did('purchase', 'close', order);
      expect([await counted(), await listed('erp_payable')]).toEqual([{ deposits_to_get_back: 1 }, [-300]]);
    });
  });
});

it('nothing in the menu and no number leads to costs, closing or the export, which 0.3.0 does not have (hoterp#411)', () => {
  const LATER = /erp_(item_cost|purchase_order_cost|cost_entry|value_ledger|sales_margin|accounts_closing|accounting_export|export_)/;
  expect(config.objects!.filter(({ name }) => LATER.test(name)).length).toBeGreaterThan(5);
  type Entry = { visible?: string | { source: string }; children?: Entry[] };
  /** The entries that somebody can see. One in a hidden group is hidden with it. */
  const shown = (entries: Entry[]): Entry[] =>
    entries.filter(({ visible }) => (typeof visible === 'object' ? visible.source : visible) !== 'false').map((entry) => ({ ...entry, ...(entry.children ? { children: shown(entry.children) } : {}) }));
  const menu = JSON.stringify(config.apps!.map(({ navigation }) => shown(navigation as Entry[])));
  expect(menu).toContain('erp_receivable');
  expect(menu).not.toMatch(LATER);
  expect(menu).not.toContain('nav_costs');
  expect(JSON.stringify(AccountsHome)).not.toMatch(LATER);
});
