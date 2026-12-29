import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import config from '../fixtures/config';
import { day, PERMISSION_SETS, type Role } from '../fixtures/stock-company';
import { openAccountsOffice, type AccountsOffice } from './accounts-office';
import { ASKED, PRESSED } from './who-may-press';

const actions = new Map(config.actions!.map((action) => [action.name, action]));
const bodyOf = (name: string) => (actions.get(name)?.body as { source: string } | undefined)?.source ?? '';
/** Buttons that a later card writes. What they do is tested there; here, that they say so. */
const EMPTY = Object.keys(PRESSED).filter((name) => /throw \{ code: 'NOT_BUILT_YET' \};\s*$/.test(bodyOf(name)));
/** Links to a page. Whoever may read the document may print it, and the page shows them what they may read. */
const LINKS = Object.keys(PRESSED).filter((name) => actions.get(name)?.type === 'url');

describe('The buttons of bills and payments', () => {
  let office: AccountsOffice;
  let records: Record<string, Record<string, string>>;
  beforeAll(async () => {
    office = await openAccountsOffice();
    await office.empty();
    const seed = async (object: string, values: Record<string, unknown>) => (await office.stack.seed(object, [values]))[0].id as string;
    const [NORTH, MILL, DESK, MAIN, Bank] = ['NORTH', 'MILL', 'DESK', 'MAIN', 'Bank'].map(office.idOf);
    records = {};
    const add = async (object: string, status: string, values: Record<string, unknown>) =>
      ((records[object] ??= {})[status] = await seed(object, status === 'any' ? values : { ...values, status }));
    for (const status of ['draft', 'confirmed']) {
      for (const [order, party] of [['erp_sales_order', { customer: NORTH }], ['erp_purchase_order', { supplier: MILL }]] as const) {
        const id = await add(order, status, { ...party, currency: 'USD' });
        (records[`${order}_line`] ??= {})[status] = await seed(`${order}_line`, { [order.slice(4)]: id, item: DESK, warehouse: MAIN, quantity: 1 });
      }
    }
    const movement = await add('erp_stock_movement', 'posted', { movement_type: 'issue', reason: 'sale', from_warehouse: MAIN, customer: NORTH });
    records.erp_stock_movement_line = { posted: await seed('erp_stock_movement_line', { stock_movement: movement, line_number: 1, item: DESK, quantity: 1, unit: 'H87' }) };
    await add('erp_purchase_receipt', 'posted', { supplier: MILL });
    for (const status of ['draft', 'posted']) {
      await add('erp_sales_bill', status, { customer: NORTH });
      await add('erp_purchase_bill', status, { supplier: MILL });
      await add('erp_customer_payment', status, { customer: NORTH, money_account: Bank, amount: 5 });
      await add('erp_supplier_payment', status, { supplier: MILL, money_account: Bank, amount: 5 });
    }
    const source = { source_document_number: 'D1', currency: 'USD', amount: 5 };
    const [{ id: posted_by }] = await office.rows('sys_user', { email: 'accounts@example.com' });
    for (const [object, party, source_object] of [['erp_receivable', { customer: NORTH }, 'erp_sales_bill'], ['erp_payable', { supplier: MILL }, 'erp_purchase_bill']] as const) {
      const from = { ...source, source_object, source_record: records[source_object].posted };
      const item = await add(object, 'any', { ...party, ...from, kind: 'bill', item_date: day(), open_amount: 5 });
      await add(`${object}_entry`, 'any', { ...from, [object.slice(4)]: item, entry_date: day(), kind: 'matched', posted_by, posted_at: new Date().toISOString() });
    }
    records.erp_customer = { any: NORTH };
    records.erp_supplier = { any: MILL };
  });
  afterAll(() => office?.close());

  const press = async (name: string, by: Role) => {
    const { on, status = 'any' } = PRESSED[name];
    const id = records[on][status];
    const answer = await office.press(on, name, id, by, ASKED[name]);
    // A button of the row's own menu that is for ticked rows as well.
    if (ticked.has(name)) {
      const { ok, status, code, message } = await office.pressTicked(on, name, [id], by, ASKED[name]);
      expect({ ok, status, code, message }, `${by} ticks one`).toMatchObject({ ok: answer.ok, status: answer.status, code: answer.code, message: answer.message });
    }
    return answer;
  };
  const views = config.views!.flatMap((view) => [view.list, ...Object.values(view.listViews ?? {})]) as { bulkActionDefs?: { name: string; operation: string }[] }[];
  const ticked = new Set(views.flatMap((view) => view?.bulkActionDefs ?? []).filter(({ operation, name }) => operation === 'custom' && name in PRESSED).map(({ name }) => name));

  it('are all named here', () => {
    const objects = /^erp_(sales_bill|purchase_bill|customer_payment|supplier_payment|receivable|payable)/;
    const theirs = [...actions.values()].filter(({ name, objectName }) => objects.test(objectName!) || /^erp_(bill|credit|settle)_(?!of_materials)|_statement$|_approve_credit$|_take_approval_back$|_deposit(_again)?$|_credit_limits$|^erp_(customer|supplier)_(open|to_match)$/.test(name));
    expect(theirs.map(({ name }) => name).sort()).toEqual(Object.keys(PRESSED).sort());
  });

  it('a button for ticked rows is in the menu of the row too, because one ticked row offers only that', () => {
    expect(ticked.size).toBeGreaterThan(0);
    for (const name of ticked) expect(actions.get(name)!.locations, name).toContain('record_row');
  });

  it('an AI agent is offered Bill, Post and Match, and asks before it presses them', () => {
    const offered = Object.keys(PRESSED).filter((name) => actions.get(name)!.ai?.exposed);
    expect(offered.sort()).toEqual(Object.keys(PRESSED).filter((name) => /^erp_(bill|post|match)_/.test(name)).sort());
    for (const name of offered) expect(actions.get(name)!.ai, name).toMatchObject({ requiresConfirmation: true });
  });

  it.each(Object.keys(PRESSED).filter((name) => !LINKS.includes(name)))('%s is refused to whoever may not press it', async (name) => {
    for (const role of Object.keys(PERMISSION_SETS) as Role[]) {
      if (PRESSED[name].may.includes(role)) continue;
      const answer = await press(name, role);
      expect(answer, role).toMatchObject({ ok: false });
      expect([403, 404], `${role}: ${answer.message}`).toContain(answer.status);
      expect(answer.code, role).not.toBe('NOT_BUILT_YET');
    }
  });

  it('a link that needs a right is shown to those who may press it', () => {
    const guarded = LINKS.filter((name) => actions.get(name)!.requiredPermissions?.length);
    expect(guarded).toContain('erp_customer_to_match');
    for (const name of guarded) {
      const holds = (set: (typeof PERMISSION_SETS)[Role]) => actions.get(name)!.requiredPermissions!.every((right) => config.permissions!.find((one) => one.name === set)?.systemPermissions?.includes(right));
      expect((Object.keys(PERMISSION_SETS) as Role[]).filter((role) => holds(PERMISSION_SETS[role])).sort(), name).toEqual([...PRESSED[name].may].sort());
    }
  });

  // Last, because what one of them does changes the document that the next one presses it on. A rule may refuse them, and never for want of a right.
  it('and whoever may press a button is not refused for want of a right', async () => {
    const byRule = new Set<string>();
    for (const name of Object.keys(PRESSED).filter((name) => !LINKS.includes(name)))
      for (const role of PRESSED[name].may) {
        const { ok, status, code } = await office.press(PRESSED[name].on, name, records[PRESSED[name].on][PRESSED[name].status ?? 'any'], role, ASKED[name]);
        if (!ok && [401, 403, 404].includes(status)) byRule.add(`${name} ${role} ${status} ${code}`);
      }
    expect([...byRule]).toEqual([]);
  });

  it.runIf(EMPTY.length).each(EMPTY)('%s says that it is not built yet', async (name) => {
    for (const role of PRESSED[name].may) {
      expect(await press(name, role), role).toMatchObject({ ok: false, code: 'NOT_BUILT_YET', message: 'This is not built yet.' });
    }
  });
});
