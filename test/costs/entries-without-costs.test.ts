import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeAccounts } from '../../src/logic/accounts/closing';
import { deliveredNotBilledAtClosing, deliveredNotBilledOn } from '../../src/logic/accounts/delivered-on-a-day';
import { makeExport } from '../../src/logic/accounts/export';
import { showClosedMonth, showRunningMonth } from '../../src/logic/accounts/show-month';
import { postCostEntry, reverseCostEntry } from '../../src/logic/costs/entries';
import { billedNotHereOn, receivedNotBilledOn } from '../../src/logic/costs/on-a-day';
import { whatItCosts } from '../../src/logic/costs/what-it-costs';
import config from '../fixtures/config';
import { day, type Role } from '../fixtures/stock-company';
import { openCosting, type Costingroom } from './costing-room';
import { billingCustomers } from './customers-bills';
import { WITHOUT_COSTS, holding } from './without-costs';

/** Whoever may open cost entries and margins, but does not hold *See and enter costs*, sees the rows and no amount of what goods cost. */
describe('Cost entries and margins without See and enter costs', () => {
  let room: Costingroom;
  let accounts: Role;
  let manager: Role;
  beforeAll(async () => {
    room = await openCosting(WITHOUT_COSTS);
    await room.currency('USD');
    [accounts, manager] = [await holding(room, 'own_accounts'), await holding(room, 'own_manager')];
  });
  afterAll(() => room?.close());
  const read = async (by: Role, object: string, fields: string[]) => {
    const answer = await room.call(by, 'GET', `/data/${object}?limit=500`);
    expect(answer).toMatchObject({ ok: true });
    return (answer.data.records as Record<string, unknown>[]).map((row) => fields.map((field) => (row[field] == null ? null : Number(row[field]))));
  };

  it('a cost entry, which is then neither entered with an amount nor posted nor reversed', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 2, unit_cost: 1 }], { date: day(-3) });
    const [{ id: movement_line }] = await room.rows('erp_stock_movement_line');
    const added = await room.entered({ kind: 'added_cost', amount: 30 }, [{ movement_line }]);
    expect(await room.postEntry(added)).toMatchObject({ ok: true });
    const set = await room.entered({ kind: 'set_cost' }, [{ movement_line, unit_cost: 7 }]);
    const [ENTRY, LINE] = ['erp_cost_entry', 'erp_cost_entry_line'];
    expect(new Set((await read('accountsManager', ENTRY, ['amount'])).flat())).toEqual(new Set([30, null]));
    expect(await read(manager, ENTRY, ['amount'])).toEqual([[null], [null]]);
    const lines = await read('accountsManager', LINE, ['line_number', 'unit_cost', 'share']);
    expect(lines).toHaveLength(2);
    expect(lines).toEqual(expect.arrayContaining([[1, null, 30], [1, 7, null]]));
    expect(await read(manager, LINE, ['line_number', 'unit_cost', 'share'])).toEqual([[1, null, null], [1, null, null]]);
    expect(await room.call(accounts, 'POST', `/data/${ENTRY}`, { kind: 'added_cost', amount: 5 })).toMatchObject({ ok: false, status: 403 });
    // Post reads a hidden field, so the platform does not know it for them.
    for (const [action, { id }, status] of [['erp_post_cost_entry', set, 404], ['erp_reverse_cost_entry', added, 403]] as const) expect(await room.press(ENTRY, action, id, manager), action).toMatchObject({ ok: false, status });
  });

  it('a margin, of which only what was billed is left', async () => {
    const bills = await billingCustomers(room);
    await room.receive('MAIN', [{ item: 'DESK', quantity: 2, unit_cost: 100 }], { date: day(-9) });
    const { lines: [order_line] } = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 1, price: 180 }] });
    await room.delivered({ with: 'NORTH', date: day(-8), lines: [{ for: order_line, quantity: 1 }] });
    await bills.billed(-8, [{ order_line, quantity: 1, price: 180 }]);
    expect(await room.run()).toBeUndefined();
    const [[amount, cost, margin]] = await read('accountsManager', 'erp_sales_margin', ['amount', 'cost', 'margin']);
    expect([amount, amount! - cost!]).toEqual([180, margin]);
    expect(await read(manager, 'erp_sales_margin', ['amount', 'cost', 'margin'])).toEqual([[180, null, null]]);
    // The menu offers neither the list, which has no margin for them, nor a report that is refused.
    const menu = async (by: Role) => JSON.stringify((await room.call(by, 'GET', '/meta/app/erp_app')).data);
    const [theirs, less] = [await menu('accountsManager'), await menu(manager)];
    for (const entry of ['nav_margins', 'nav_margins_by_customer', 'nav_margins_by_item', 'nav_margins_by_month']) expect([theirs.includes(`"${entry}"`), less.includes(`"${entry}"`)], entry).toEqual([true, false]);
  });

  it('an export, of which the cost journal keeps its lines and no amount, and the other files everything', async () => {
    const seed = async (object: string, values: Record<string, unknown>) => (await room.stack.seed(object, [values]))[0].id as string;
    const accounting_export = await seed('erp_accounting_export', { through: day(-1), status: 'made', busy: false });
    const file = (sheet: string, columns: string) => seed('erp_export_file', { accounting_export, sheet, part: 1, rows: 1, position: 1, columns });
    const [journal, bills] = [await file('cost_journal', 'document,booked_for,debit,credit'), await file('sales_bills', 'document,amount')];
    await seed('erp_export_row', { export_file: journal, row_number: 1, document: 'CJ-1', booked_for: 'scrap', debit: 4321.5 });
    await seed('erp_export_row', { export_file: journal, row_number: 2, document: 'CJ-1', booked_for: 'stock', credit: 4321.5 });
    await seed('erp_export_row', { export_file: bills, row_number: 1, document: 'SB-1', currency: 'USD', amount: 765.25 });
    const shown = ['debit', 'credit', 'amount'];
    const sorted = async (by: Role) => (await read(by, 'erp_export_row', shown)).map((row) => row.join()).sort();
    expect(await sorted('accounts')).toEqual([',,765.25', ',4321.5,', '4321.5,,']);
    expect(await sorted(accounts)).toEqual([',,', ',,', ',,765.25']);
    // On the cost journal these two are for who sees its amounts.
    for (const name of ['erp_download_excel', 'erp_download_csv']) expect(JSON.stringify(config.actions!.find((action) => action.name === name)!.visible), name).toContain("record.sheet != 'cost_journal' || current_user.hasCapability('erp_see_costs')");
    // The links of the buttons CSV and For Excel.
    const loaded = async (by: Role, id: string, fields: string) => {
      const query = `format=csv&fields=${fields}&orderby=row_number:asc&limit=50000&filter=${encodeURIComponent(JSON.stringify({ export_file: id }))}`;
      return (await room.stack.apiAs((room.tokens as Record<string, string>)[by], 'GET', `/data/erp_export_row/export?${query}`)).text();
    };
    expect(await loaded('accounts', journal, 'document,booked_for,debit,credit')).toContain('4321.5');
    expect(await loaded(accounts, journal, 'document,booked_for,debit,credit')).not.toContain('4321');
    expect(await loaded(accounts, bills, 'document,amount')).toContain('765.25');
    expect(await room.call(accounts, 'POST', '/actions/erp_accounting_export/erp_make_accounting_export', { params: { through: day(-1) } })).toMatchObject({ ok: false, status: 403 });
  });

  it('the hourly rate of a production report', async () => {
    const [{ id }] = await room.stack.seed('erp_production_report_cost', [{ report: 'none', hourly_rate: 43.21 }]);
    for (const [by, rate] of [['purchasing', 43.21], [await holding(room, 'own_purchasing'), null]] as const) {
      const answer = await room.call(by, 'GET', `/data/erp_production_report_cost/${id}`);
      expect([answer.status, answer.data?.record?.hourly_rate ?? null], by).toEqual([200, rate]);
    }
  });

  it('every amount of what goods and work cost asks for it', () => {
    const asks = ['erp_value_ledger', 'erp_item_cost', 'erp_purchase_order_cost', 'erp_cost_entry', 'erp_cost_entry_line', 'erp_sales_margin', 'erp_production_report_cost', 'erp_export_row'].flatMap((name) =>
      Object.entries(config.objects!.find((object) => object.name === name)!.fields as Record<string, { requiredPermissions?: string[] }>).filter(([, field]) => field.requiredPermissions?.join() === 'erp_see_costs').map(([field]) => `${name}.${field}`));
    expect(asks).toEqual([
      'erp_value_ledger.amount', 'erp_item_cost.value', 'erp_item_cost.average', 'erp_item_cost.last_value', 'erp_item_cost.last_known', 'erp_purchase_order_cost.amount',
      'erp_cost_entry.amount', 'erp_cost_entry_line.unit_cost', 'erp_cost_entry_line.share', 'erp_sales_margin.cost', 'erp_sales_margin.margin', 'erp_production_report_cost.hourly_rate', 'erp_export_row.debit', 'erp_export_row.credit',
    ]);
  });

  it('the reports of margins ask for both capabilities', () => {
    type Entry = { id: string; requiredPermissions?: string[]; children?: Entry[] };
    const every = (entries: Entry[]): Entry[] => entries.flatMap((entry) => [entry, ...every(entry.children ?? [])]);
    const asks = Object.fromEntries(every(config.apps!.flatMap(({ areas }) => (areas ?? []).flatMap(({ navigation }) => navigation as Entry[]))).map(({ id, requiredPermissions }) => [id, requiredPermissions]));
    for (const by of ['customer', 'item', 'month']) expect(asks[`nav_margins_by_${by}`], by).toEqual(['erp_see_margins', 'erp_see_costs']);
  });

  it('every button that shows or writes such an amount asks for it, and so does its function', async () => {
    const BUTTONS = {
      erp_what_it_costs: whatItCosts, erp_received_not_billed_on: receivedNotBilledOn, erp_billed_not_here_on: billedNotHereOn, erp_delivered_not_billed_on: deliveredNotBilledOn, erp_delivered_not_billed_at_closing: deliveredNotBilledAtClosing,
      erp_running_month: showRunningMonth, erp_month_of_closing: showClosedMonth, erp_close_accounts: closeAccounts, erp_post_cost_entry: postCostEntry, erp_reverse_cost_entry: reverseCostEntry, erp_make_accounting_export: makeExport,
    } as Record<string, (input: any, ctx: any) => unknown>;
    // A button above the costs or the closings that is new belongs here too, unless it only opens a page.
    const about = config.actions!.filter(({ name, objectName, type }) => name === 'erp_make_accounting_export' || type !== 'url' && ['erp_value_ledger', 'erp_item_cost', 'erp_purchase_order_cost', 'erp_cost_entry', 'erp_accounts_closing', 'erp_sales_margin'].includes(objectName!));
    expect(about.map(({ name }) => name).sort()).toEqual(Object.keys(BUTTONS).sort());
    const user = { id: 'one', systemPermissions: ['erp_enter_money', 'erp_manage_money', 'erp_set_costs'] };
    for (const { name, requiredPermissions } of about) {
      expect(requiredPermissions, name).toContain('erp_see_costs');
      const closing = { id: 'none', closed_through: day(-1) };
      const api = { object: () => ({ findOne: async () => closing, find: async () => [closing] }) };
      await expect((async () => BUTTONS[name]({ day: day(-1), closed_through: day(-1), through: day(-1) }, { user, record: closing, recordId: 'none', session: {}, api }))(), name).rejects.toMatchObject({ code: 'NOT_ALLOWED' });
    }
    // Of both kinds: who may post a cost entry depends on its kind.
    for (const kind of ['added_cost', 'set_cost']) await expect((async () => postCostEntry({}, { user, record: { id: 'none', kind }, recordId: 'none', session: {} } as never))(), kind).rejects.toMatchObject({ code: 'NOT_ALLOWED' });
  });
});
