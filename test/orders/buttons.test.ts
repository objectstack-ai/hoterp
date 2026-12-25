import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import config from '../fixtures/config';
import { PERMISSION_SETS, type Role } from '../fixtures/stock-company';
import { PRESSED as MONEY_BUTTONS } from '../money/who-may-press';
import { PLANNING_BUTTONS } from '../planning/who-may-press';
import { openOrderroom } from './orderroom';
import { ONLY_TICKED, ORDER_BUTTONS, PRESSED, PRINTED } from './who-may-press';

const actions = new Map(config.actions!.map((action) => [action.name, action]));
const bodyOf = (name: string) => (actions.get(name)?.body as { source: string } | undefined)?.source ?? '';
/** Buttons that a later card writes. What they do is tested there; here, that they say so. ⛔ Not every body with the words: a receipt says so only of a line for outside work. */
const EMPTY = Object.keys(PRESSED).filter((name) => bodyOf(name).trimEnd().endsWith("throw { code: 'NOT_BUILT_YET' };"));

describe('The buttons of orders, deliveries and receipts', () => {
  let room: Awaited<ReturnType<typeof openOrderroom>>;
  let records: Record<string, Record<string, string>>;
  beforeAll(async () => {
    room = await openOrderroom();
    const seed = async (object: string, values: Record<string, unknown>) => (await room.stack.seed(object, [values]))[0].id as string;
    const [NORTH, MILL, MAIN, DESK] = ['NORTH', 'MILL', 'MAIN', 'DESK'].map(room.idOf);
    records = {};
    for (const [order, party, document, moved] of [
      ['erp_sales_order', { customer: NORTH }, 'erp_delivery', 'delivery'],
      ['erp_purchase_order', { supplier: MILL }, 'erp_purchase_receipt', 'purchase_receipt'],
    ] as const) {
      for (const status of ['draft', 'confirmed']) {
        const id = await seed(order, { ...party, currency: 'USD', status });
        const line = await seed(`${order}_line`, { [order.slice(4)]: id, item: DESK, warehouse: MAIN, quantity: 1, unit: 'H87' });
        (records[order] ??= {})[status] = id;
        (records[`${order}_line`] ??= {})[status] = line;
      }
      for (const status of ['draft', 'posted']) {
        const id = await seed(document, { ...party, warehouse: MAIN, status });
        await seed(`${document}_line`, { [moved]: id, order_line: records[`${order}_line`].confirmed, item: DESK, quantity: 1, unit: 'H87' });
        (records[document] ??= {})[status] = id;
      }
    }
    records.erp_item = { draft: DESK };
    const request = await seed('erp_purchase_request', { status: 'submitted' });
    records.erp_purchase_request = { submitted: request };
    records.erp_purchase_request_line = { submitted: await seed('erp_purchase_request_line', { purchase_request: request, item: DESK, warehouse: MAIN, quantity: 1, unit: 'H87' }) };
    records.erp_reorder_level = { draft: await seed('erp_reorder_level', { item: DESK, warehouse: MAIN, minimum: 1, target: 5 }) };
  });
  afterAll(() => room?.close());

  /** A button of the row's own menu is pressed there, and for ticked rows. */
  const inRow = (name: string) => !!actions.get(name)!.locations?.includes('record_row');
  const press = async (name: string, by: Role) => {
    const { on, status, asks } = PRESSED[name];
    const params = asks === 'item' ? { item: room.idOf('DESK') } : asks ? { [asks]: 'Not this year' } : {};
    const id = records[on][status];
    if (name in ONLY_TICKED) return room.pressTicked(on, name, [id], by, params);
    const answer = await room.press(on, name, id, by, params);
    if (inRow(name) && !Object.values(ONLY_TICKED).includes(name)) {
      const { ok, status, code, message } = await room.pressTicked(on, name, [id], by, params);
      expect({ ok, status, code, message }, `${by} ticks one`).toMatchObject({ ok: answer.ok, status: answer.status, code: answer.code, message: answer.message });
    }
    return answer;
  };

  it('are all named here, but for that of planning on an item: test/planning/buttons.test.ts', () => {
    const objects = new Set(['erp_sales_order', 'erp_purchase_order', 'erp_delivery', 'erp_purchase_receipt', 'erp_purchase_request', 'erp_reorder_level', 'erp_item'].flatMap((name) => [name, `${name}_line`]));
    const theirs = [...actions.values()].filter(({ objectName, name }) => objects.has(objectName!) && !(name in PLANNING_BUTTONS) && !(name in MONEY_BUTTONS)).map(({ name }) => name); // those: buttons.test.ts in test/planning and test/money
    expect(theirs.sort()).toEqual([...ORDER_BUTTONS].sort());
    for (const name of ORDER_BUTTONS) expect([name, actions.get(name)!.type]).toEqual([name, PRINTED.includes(name) ? 'url' : 'script']);
  });

  it('a button for ticked rows is in the menu of the row too, because one ticked row offers only that', () => {
    const views = config.views!.flatMap((view) => [view.list, ...Object.values(view.listViews ?? {})]) as { bulkActionDefs?: { name: string; operation: string }[] }[];
    const ticked = new Set(views.flatMap((view) => view?.bulkActionDefs ?? []).filter(({ name, operation }) => operation === 'custom' && ORDER_BUTTONS.includes(name)).map(({ name }) => ONLY_TICKED[name] ?? name));
    expect([...ticked].sort()).toEqual(Object.keys(PRESSED).filter(inRow).sort());
  });

  it.each(Object.keys(PRESSED))('%s is refused to whoever may not press it', async (name) => {
    for (const role of Object.keys(PERMISSION_SETS) as Role[]) {
      if (PRESSED[name].may.includes(role)) continue;
      const answer = await press(name, role);
      expect(answer, role).toMatchObject({ ok: false });
      expect([403, 404], `${role}: ${answer.message}`).toContain(answer.status);
      expect(answer.code, role).not.toBe('NOT_BUILT_YET');
    }
  });

  it.runIf(EMPTY.length).each(EMPTY)('%s says that it is not built yet', async (name) => {
    for (const role of PRESSED[name].may) {
      expect(await press(name, role), role).toMatchObject({ ok: false, code: 'NOT_BUILT_YET', message: 'This is not built yet.' });
    }
  });

  // The platform answers 404 to someone who does not see a price when the body names a price field of the object the button is on (design, *Measured*).
  it('no button names a price of its own object when one of those who may press it does not see that price', () => {
    const sees: Record<string, Role[]> = { sales: ['sales', 'masterData'], purchase: ['purchasing', 'manager', 'seesCosts'] };
    for (const [name, { on, may }] of Object.entries(PRESSED)) {
      const side = on.match(/^erp_(sales|purchase)_order/)?.[1];
      if (side && may.some((role) => !sees[side].includes(role))) expect(bodyOf(name), name).not.toMatch(/\b(price|discount|amount|total|tax|total_with_tax|deposit_percent|deposit_amount|credit_approved_total)\b/);
    }
  });
});
