import assert from 'node:assert/strict';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ProductionHome } from '../../src/dashboards/production.dashboard';
import { StockHome } from '../../src/dashboards/stock-home.dashboard';
import { ISSUE_REASONS, RECEIPT_REASONS } from '../../src/objects/stock-reasons';
import { countroom } from '../counts/countroom';
import config from '../fixtures/config';
import { day, PERMISSION_SETS, type Role } from '../fixtures/stock-company';
import { openStockroom } from '../movements/stockroom';
import { MAINTENANCE_BUTTONS } from '../equipment/who-may-press';
import { QUALITY_BUTTONS } from '../quality/who-may-press';
import { MAKING_BUTTONS } from '../making/who-may-press';
import { CHECK_BUTTONS } from '../checks/who-may-press';
import { COST_BUTTONS } from '../costs/who-may-press';
import { PRESSED } from '../money/who-may-press';
import { PLANNING_BUTTONS } from '../planning/who-may-press';
import { BLANKET_BUTTONS } from '../orders/blanket/who-may-press';
import { ORDER_BUTTONS } from '../orders/who-may-press';
import { OUTSIDE_BUTTONS } from '../outside/who-may-press';
import { SHELF_BUTTONS } from '../shelves/who-may-press';
import { reversing } from '../reverse/reversing';

// The role table of docs/stages/01/design.md, once documents are posted. What each role reads, saves and exports: matrix.test.ts.
type Person = Role | 'administrator' | 'installer' | `holder of ${string}`;

/** The company with more people: whoever holds a position, and `installer`, who administers the installation and holds nothing of ours. */
const open = async () => {
  const stockroom = await openStockroom();
  const { stack } = stockroom;
  const tokens = stockroom.tokens as Record<Person, string>;
  /** Signs someone up and gives them positions, as an administrator does under Position Holders. */
  const hire = async (person: Person, positions: string[]) => {
    const email = `${person.replaceAll(/[ _]/g, '-')}@example.com`;
    tokens[person] = await stack.signUp(email);
    const [{ id }] = await stack.rows('sys_user', { email });
    for (const position of positions) await stack.seed('sys_user_position', [{ user_id: id, position }]);
  };
  tokens.installer = await stack.signIn();
  await hire('administrator', ['erp_administrator']);
  // Both rooms have an `addLine`: that of a count, and that of a movement under a name of its own.
  const room = { ...countroom(stockroom), ...reversing(stockroom), addMovementLine: stockroom.addLine };
  return { ...room, hire, empty: stockroom.empty, close: stockroom.close, as: (person: Person) => person as Role };
};

describe('Who may do what', () => {
  let room: Awaited<ReturnType<typeof open>>;
  beforeAll(async () => {
    room = await open();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  afterEach(() => room.addsUp());

  const ask = (person: Person, method: string, path: string, body?: unknown) => room.call(room.as(person), method, `/data/${path}`, body);
  const yes = { ok: true };
  const no = { ok: false, status: 403 };

  it('EX-01-48 The role table', async () => {
    const issue = { type: 'issue' as const, from: 'MAIN', lines: [{ item: 'DESK', quantity: 1 }] };
    const newMovement = { movement_type: 'receipt', reason: 'purchase', to_warehouse: room.idOf('MAIN') };
    const newItem = (code: string) => ({ code, name: 'New', base_unit: 'H87', decimals: 0 });
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }]);
    const [balance] = await room.rows('erp_stock_balance');
    const [ledgerRow] = await room.rows('erp_stock_ledger');

    // Employee
    expect(await ask('employee', 'GET', 'erp_stock_balance')).toMatchObject(yes);
    expect(await ask('employee', 'GET', 'erp_stock_ledger')).toMatchObject(no);
    expect(await ask('employee', 'POST', 'erp_stock_movement', newMovement)).toMatchObject(no);

    // Stock clerk
    const sale = await room.draft({ ...issue, reason: 'sale' });
    expect(await room.post(sale.id)).toMatchObject(yes);
    const scrap = await room.draft({ ...issue, reason: 'scrap' });
    expect(await room.post(scrap.id)).toMatchObject({ ok: false, code: 'REASON_NOT_ALLOWED' });
    expect(await room.move({ type: 'receipt', to: 'MAIN', reason: 'found', lines: [{ item: 'DESK', quantity: 1 }] }))
      .toMatchObject({ ok: false, code: 'REASON_NOT_ALLOWED' });

    expect(await room.reverse(sale.id, {}, 'clerk')).toMatchObject(no);
    const count = await room.loaded();
    await room.enter(count.id, 'DESK', 9);
    expect(await room.postCount(count.id, 'clerk')).toMatchObject(no);
    // Posted by a manager, so that there is a quantity to read. Nothing differs, so nothing moves.
    expect(await room.postCount(count.id)).toMatchObject(yes);
    const countLine = `erp_stock_count_line/${(await room.lineOf(count.id, 'DESK')).id}`;
    expect(Number((await ask('manager', 'GET', countLine)).data.record.system_quantity)).toBe(9);
    const read = (await ask('clerk', 'GET', countLine)).data.record;
    expect(Number(read.counted_quantity)).toBe(9);
    expect(read).not.toHaveProperty('system_quantity');
    expect(read).not.toHaveProperty('difference');

    expect(await ask('clerk', 'PATCH', `erp_stock_balance/${balance.id}`, { on_hand: 99 })).toMatchObject(no);
    expect(await ask('clerk', 'PATCH', `erp_stock_ledger/${ledgerRow.id}`, { quantity: 99 })).toMatchObject(no);
    await ask('clerk', 'PATCH', `erp_stock_movement/${scrap.id}`, { status: 'posted' });
    expect(await room.status(scrap.id)).toBe('draft');

    // Stock manager
    expect(await room.post(scrap.id, 'manager')).toMatchObject(yes);
    expect(await room.reverse(sale.id, {}, 'manager')).toMatchObject(yes);
    expect(await ask('manager', 'POST', 'erp_stock_closing', { closed_through: day(-30) })).toMatchObject(yes);
    expect(await ask('manager', 'POST', 'erp_item', newItem('BENCH'))).toMatchObject(no);
    expect(await ask('manager', 'PATCH', `erp_stock_balance/${balance.id}`, { on_hand: 99 })).toMatchObject(no);

    // Master data
    expect(await ask('masterData', 'POST', 'erp_item', newItem('STOOL'))).toMatchObject(yes);
    expect(await ask('masterData', 'POST', 'erp_stock_movement', newMovement)).toMatchObject(no);

    // Administrator, of HotERP and of the installation
    for (const person of ['administrator', 'installer'] as const) {
      expect(await ask(person, 'PATCH', `erp_stock_ledger/${ledgerRow.id}`, { quantity: 99 })).toMatchObject(no);
      expect(await ask(person, 'PATCH', `erp_stock_balance/${balance.id}`, { on_hand: 99 })).toMatchObject(no);
    }

    expect(await room.onHand()).toEqual({ 'DESK MAIN': 9 });
    expect(await room.quantities()).toEqual([10, -1, -1, 1]);
  });

  /** Who may press which button, each on a document that lacks nothing but the right. */
  const BUTTONS: Record<string, { may: Role[]; document: () => Promise<string> }> = {
    erp_post_movement: { may: ['clerk', 'manager'], document: async () => (await room.draft(transfer)).id },
    erp_reverse_movement: { may: ['manager'], document: async () => (await room.moved(transfer)).id },
    erp_correct_stock_movement: { may: ['manager'], document: async () => (await room.moved(transfer)).id },
    erp_copy_movement: { may: ['clerk', 'manager'], document: async () => (await room.moved(transfer)).id },
    erp_fill_in_batches: { may: ['clerk', 'manager'], document: async () => (await room.draft({ ...transfer, lines: [{ item: 'GLUE', quantity: 1 }] })).id },
    erp_load_stock: { may: ['clerk', 'manager'], document: async () => (await room.startCount()).id },
    erp_post_count: {
      may: ['manager'],
      document: async () => {
        const { id } = await room.loaded();
        await room.enter(id, 'DESK', 4);
        return id;
      },
    },
    erp_work_out_differences: {
      may: ['manager'],
      document: async () => {
        const { id } = await room.loaded();
        await room.enter(id, 'DESK', 4);
        return id;
      },
    },
  };
  /** A link to a page. Whoever may read the document may print it, and the page shows them what they may read. The downloads are of an export: test/money/export/rules.test.ts. */
  const LINKS = ['erp_print_count', 'erp_print_movement', 'erp_download_csv', 'erp_download_excel', 'erp_download_invoices', 'erp_show_line_of_bill'];
  const transfer = { type: 'transfer' as const, from: 'MAIN', to: 'SHOP', lines: [{ item: 'DESK', quantity: 1 }] };

  it('names every button of the app, but those with a buttons.test.ts in test/orders, test/making, test/outside, test/planning, test/equipment, test/quality, test/money, test/costs, test/shelves and test/checks', () => {
    const ours = config.actions!.filter(({ name }) => ![...ORDER_BUTTONS, ...BLANKET_BUTTONS, ...SHELF_BUTTONS, ...CHECK_BUTTONS, ...MAKING_BUTTONS, ...OUTSIDE_BUTTONS, ...Object.keys(PLANNING_BUTTONS), ...MAINTENANCE_BUTTONS, ...QUALITY_BUTTONS, ...Object.keys(PRESSED), ...COST_BUTTONS].includes(name));
    expect([...Object.keys(BUTTONS), ...LINKS].sort()).toEqual(ours.map(({ name }) => name).sort());
    for (const { name, type } of ours) expect([name, type]).toEqual([name, LINKS.includes(name) ? 'url' : 'script']);
  });

  describe.each(Object.keys(BUTTONS))('%s', (button) => {
    it.each([...Object.keys(PERMISSION_SETS), 'administrator', 'installer'] as Person[])('pressed by %s', async (person) => {
      const { may, document } = BUTTONS[button];
      await room.batch('GLUE', 'L1');
      await room.receive('MAIN', [{ item: 'DESK', quantity: 5 }, { item: 'GLUE', batch: 'L1', quantity: 5 }]);
      const object = config.actions!.find(({ name }) => name === button)!.objectName!;
      const id = await document();
      const everything = async () =>
        Object.fromEntries(await Promise.all(['erp_stock_movement', 'erp_stock_movement_line', 'erp_stock_count', 'erp_stock_count_line', 'erp_stock_ledger', 'erp_stock_balance']
          .map(async (name) => [name, await room.rows(name)])));
      const before = await everything();
      const answer = await room.call(room.as(person), 'POST', `/actions/${object}/${button}/${id}`, { params: {} });
      if (person === 'administrator' || may.includes(person as Role)) {
        expect(answer).toMatchObject(yes);
        expect(await everything()).not.toEqual(before);
      } else {
        expect(answer).toMatchObject({ ...no, code: 'PERMISSION_DENIED' });
        expect(await everything()).toEqual(before);
      }
    });
  });

  it.each([['receipt', 'opening_stock'], ['receipt', 'found'], ['receipt', 'other'], ['issue', 'scrap'], ['issue', 'other']] as const)(
    'a %s with the reason %s is posted by a manager and stays a draft for a clerk', async (type, reason) => {
      await room.receive('MAIN', [{ item: 'DESK', quantity: 5 }]);
      const place = type === 'receipt' ? { to: 'MAIN' } : { from: 'MAIN' };
      const { id } = await room.draft({ type, reason, note: 'What happened', ...place, lines: [{ item: 'DESK', quantity: 1 }] });
      expect(await room.post(id, 'clerk')).toMatchObject({ ok: false, code: 'REASON_NOT_ALLOWED' });
      expect(await room.status(id)).toBe('draft');
      expect(await room.post(id, 'manager')).toMatchObject(yes);
    });

  it.each([...RECEIPT_REASONS.map(({ value }) => ['receipt', value]), ...ISSUE_REASONS.map(({ value }) => ['issue', value])]
    .filter(([, reason]) => !['opening_stock', 'found', 'scrap'].includes(reason)))('a clerk posts a %s with the reason %s', async (type, reason) => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 5 }]);
    const place = type === 'receipt' ? { to: 'MAIN' } : { from: 'MAIN' };
    expect(await room.move({ type: type as 'receipt' | 'issue', reason, ...place, lines: [{ item: 'DESK', quantity: 1 }] })).toMatchObject(yes);
  });

  it('an issue of a batch that has expired since is posted by a manager, and by a clerk only when it goes back to the supplier', async () => {
    await room.batch('GLUE', 'L1', day(-1));
    await room.receive('MAIN', [{ item: 'GLUE', batch: 'L1', quantity: 5 }], { date: day(-5) });
    const issue = (reason: string, note?: string) =>
      room.draft({ type: 'issue', reason, note, from: 'MAIN', date: day(-1), lines: [{ item: 'GLUE', batch: 'L1', quantity: 1 }] });
    for (const reason of ['sale', 'used_in_making', 'own_use', 'sample']) {
      const { id } = await issue(reason);
      expect(await room.post(id, 'clerk'), reason).toMatchObject({ ...no, code: 'BATCH_EXPIRED_SINCE' });
      expect(await room.status(id)).toBe('draft');
    }
    for (const reason of ['scrap', 'other']) expect(await room.post((await issue(reason, 'It leaked')).id, 'clerk'), reason).toMatchObject({ ...no, code: 'REASON_NOT_ALLOWED' });
    expect(await room.post((await issue('returned_to_supplier')).id, 'clerk')).toMatchObject(yes);
    expect(await room.post((await issue('sale')).id, 'manager')).toMatchObject(yes);
    expect(await room.onHand()).toEqual({ 'GLUE L1 MAIN': 3 });
  });

  // Holding everything there is to hold does not open the books.
  it.each(['administrator', 'installer'] as const)('%s writes no ledger row, no balance and no status, and changes nothing that is posted', async (person) => {
    const posted = await room.receive('MAIN', [{ item: 'DESK', quantity: 5 }]);
    const draft = await room.draft(transfer);
    const draftCount = await room.startCount('SHOP');
    const count = await room.loaded();
    await room.enter(count.id, 'DESK', 4);
    expect(await room.postCount(count.id)).toMatchObject(yes);
    const [{ id: balance, ...balanceValues }] = await room.rows('erp_stock_balance');
    const [{ id: ledgerRow, ...ledgerValues }] = await room.rows('erp_stock_ledger');
    const countLine = (await room.lineOf(count.id, 'DESK')).id;
    const notice = { item: room.idOf('DESK'), warehouse: room.idOf('MAIN') };
    const [{ id: told } = (await room.stack.seed('erp_reserved_beyond_notice', [notice]))[0]] = await room.rows('erp_reserved_beyond_notice');

    const forbidden = { ok: false, status: 403, code: 'PERMISSION_DENIED' };
    const locked = { ok: false, status: 409, code: 'RECORD_LOCKED' };
    // The ledger and the balances.
    const newBalance = { ...balanceValues, warehouse: room.idOf('SHOP') };
    expect(await ask(person, 'POST', 'erp_stock_ledger', ledgerValues), 'a new ledger row').toMatchObject(forbidden);
    expect(await ask(person, 'PATCH', `erp_stock_ledger/${ledgerRow}`, { quantity: 99 }), 'another quantity in the ledger').toMatchObject(forbidden);
    expect(await ask(person, 'DELETE', `erp_stock_ledger/${ledgerRow}`), 'a ledger row away').toMatchObject(forbidden);
    expect(await ask(person, 'POST', 'erp_stock_balance', newBalance), 'a new balance').toMatchObject(forbidden);
    expect(await ask(person, 'PATCH', `erp_stock_balance/${balance}`, { on_hand: 99 }), 'another balance').toMatchObject(forbidden);
    expect(await ask(person, 'DELETE', `erp_stock_balance/${balance}`), 'a balance away').toMatchObject(forbidden);
    // The notices of too much reserved: a new one would be sent.
    expect(await ask(person, 'POST', 'erp_reserved_beyond_notice', { ...notice, warehouse: room.idOf('SHOP') }), 'a new notice').toMatchObject(forbidden);
    expect(await ask(person, 'PATCH', `erp_reserved_beyond_notice/${told}`, { told: false }), 'another notice').toMatchObject(forbidden);
    expect(await ask(person, 'DELETE', `erp_reserved_beyond_notice/${told}`), 'a notice away').toMatchObject(forbidden);
    // A posted movement and a posted count, with their lines.
    const [line] = posted.lines;
    const onCount = { item: room.idOf('SCREW'), counted_quantity: 1 };
    expect(await ask(person, 'PATCH', `erp_stock_movement/${posted.id}`, { movement_date: day(-1) }), 'another date').toMatchObject(locked);
    expect(await ask(person, 'DELETE', `erp_stock_movement/${posted.id}`), 'a movement away').toMatchObject(locked);
    expect(await ask(person, 'PATCH', `erp_stock_movement_line/${line}`, { quantity: 99 }), 'another quantity').toMatchObject(locked);
    expect(await ask(person, 'DELETE', `erp_stock_movement_line/${line}`), 'a line away').toMatchObject(locked);
    expect(await room.addMovementLine(posted.id, { item: 'DESK', quantity: 1 }, room.as(person)), 'one more line').toMatchObject(locked);
    expect(await ask(person, 'PATCH', `erp_stock_count_line/${countLine}`, { counted_quantity: 99 }), 'another count').toMatchObject(locked);
    expect(await ask(person, 'DELETE', `erp_stock_count_line/${countLine}`), 'a counted line away').toMatchObject(locked);
    expect(await room.addLine(count.id, onCount, room.as(person)), 'one more counted line').toMatchObject(locked);
    expect(await ask(person, 'DELETE', `erp_stock_count/${count.id}`), 'a count away').toMatchObject(locked);

    // A status that someone sends along is left out, whether or not the rest is saved.
    await ask(person, 'PATCH', `erp_stock_movement/${draft.id}`, { status: 'posted' });
    await ask(person, 'PATCH', `erp_stock_count/${draftCount.id}`, { status: 'posted' });
    await ask(person, 'PATCH', `erp_stock_movement/${posted.id}`, { status: 'draft' });
    await ask(person, 'PATCH', `erp_stock_count/${count.id}`, { status: 'draft' });
    await ask(person, 'POST', 'erp_stock_movement', { movement_type: 'receipt', reason: 'purchase', to_warehouse: room.idOf('MAIN'), status: 'posted' });
    expect((await room.rows('erp_stock_movement', { status: 'posted' })).map(({ id }) => id)).toEqual([posted.id]);
    expect([await room.status(draft.id), await room.statusOf(draftCount.id), await room.statusOf(count.id)]).toEqual(['draft', 'draft', 'posted']);
    expect(await room.quantities()).toEqual([5, -1]);
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 4 });
  });

  // The tables above are about permission sets. People get theirs through a position.
  it.each([
    ['erp_stock_clerk', { movement: 201, closing: 403, item: 403 }],
    ['erp_stock_manager', { movement: 201, closing: 201, item: 403 }],
    ['erp_master_data', { movement: 403, closing: 403, item: 201 }],
    ['erp_sees_costs', { movement: 403, closing: 403, item: 403 }],
    ['erp_production', { movement: 403, closing: 403, item: 403, bill: 201, work_order: 201 }],
    ['erp_shop_floor', { movement: 403, closing: 403, item: 403 }],
    ['erp_fetches_materials', { movement: 403, closing: 403, item: 403 }],
    ['erp_administrator', { movement: 201, closing: 201, item: 201, bill: 201, work_order: 201 }],
  ])('the position %s gives its holder its rights', async (position, rights) => {
    const holder: Person = `holder of ${position}`;
    await room.hire(holder, [position]);
    expect({
      movement: (await ask(holder, 'POST', 'erp_stock_movement', { movement_type: 'receipt', reason: 'purchase', to_warehouse: room.idOf('MAIN') })).status,
      closing: (await ask(holder, 'POST', 'erp_stock_closing', { closed_through: day(-400) })).status,
      item: (await ask(holder, 'POST', 'erp_item', { code: position, name: position, base_unit: 'H87', decimals: 0 })).status,
      bill: (await ask(holder, 'POST', 'erp_bill_of_materials', { item: room.idOf('DESK') })).status,
      work_order: (await ask(holder, 'POST', 'erp_work_order', { product: room.idOf('DESK'), quantity: 1 })).status,
    }).toEqual({ bill: 403, work_order: 403, ...rights });
  });

  it('a clerk who also holds the position Sees Costs sees and enters the unit cost', async () => {
    const { lines } = await room.receive('MAIN', [{ item: 'DESK', quantity: 1, unit_cost: 100 }]);
    await room.hire('holder of both', ['erp_stock_clerk', 'erp_sees_costs']);
    const costSeenBy = async (person: Person) => (await ask(person, 'GET', `erp_stock_movement_line/${lines[0]}`)).data.record.unit_cost;
    expect(await costSeenBy('clerk')).toBeUndefined();
    expect(Number(await costSeenBy('holder of both'))).toBe(100);

    const draft = await room.draft({ type: 'receipt', to: 'MAIN', lines: [] });
    const withCost = { item: 'DESK', quantity: 1, unit_cost: 90 };
    expect(await room.addMovementLine(draft.id, withCost, 'clerk')).toMatchObject({ ...no, code: 'PERMISSION_DENIED' });
    expect(await room.rows('erp_stock_movement_line', { stock_movement: draft.id })).toEqual([]);
    expect(await room.addMovementLine(draft.id, withCost, room.as('holder of both'))).toMatchObject(yes);
  });

  it('only who sees costs sees the hourly rate of a work center, and Production keeps the center without it', async () => {
    const [{ id }] = await room.stack.seed('erp_work_center', [{ code: 'LATHE', name: 'Lathe', hourly_rate: 36 }]);
    const rateSeenBy = async (person: Person) => (await ask(person, 'GET', `erp_work_center/${id}`)).data.record.hourly_rate;
    for (const role of ['production', 'shopFloor', 'clerk', 'sales'] as const) expect([role, await rateSeenBy(role)]).toEqual([role, undefined]);
    for (const role of ['manager', 'purchasing'] as const) expect([role, Number(await rateSeenBy(role))]).toEqual([role, 36]);
    expect(await ask('production', 'PATCH', `erp_work_center/${id}`, { name: 'Big Lathe' })).toMatchObject(yes);
    expect(await ask('production', 'PATCH', `erp_work_center/${id}`, { hourly_rate: 1 })).toMatchObject({ ...no, code: 'PERMISSION_DENIED' });
  });

  it('the button that asks for a deposit is for who sees the prices of the order', () => {
    expect(config.actions!.find(({ name }) => name === 'erp_print_deposit_request')!.requiredPermissions).toEqual(['erp_see_sales_prices']);
  });

  it('no printed page names what a role is not shown', () => {
    const printed = config.pages!.filter((page) => page.print);
    expect(printed.map(({ name }) => name).sort()).toEqual([
      'erp_blanket_purchase_order_print', 'erp_blanket_sales_order_print', 'erp_complaint', 'erp_counting_sheet', 'erp_delivery_note', 'erp_deposit_request', 'erp_held_label', 'erp_inspection_sheet', 'erp_job_sheet', 'erp_maintenance_job_sheet', 'erp_material_list', 'erp_movement_slip', 'erp_payment_receipt', 'erp_picking_slip',
      'erp_purchase_order_print', 'erp_sales_bill_print', 'erp_sales_order_print', 'erp_shelf_label', 'erp_shipping_note', 'erp_statement_print', 'erp_waiting_label',
    ]);
    expect(JSON.stringify(printed)).not.toMatch(/unit_cost|system_quantity|difference|hourly_rate/);
    // An order has its prices on it, for whoever sees them, and so has the request for a deposit, whose button is for them alone. A bill or a payment is read by nobody who does not see its amounts, and a statement by nobody but who asked for it. What goes with the goods never has.
    expect(JSON.stringify(printed.filter(({ name }) => !name.endsWith('order_print') && !['erp_deposit_request', 'erp_payment_receipt', 'erp_sales_bill_print', 'erp_statement_print'].includes(name)))).not.toMatch(/price|discount|amount|total|outside_cost/);
  });

  it('who holds several positions begins at the page of the first in the order of the designs', () => {
    const named = config.apps![0].landing!.flatMap(({ item, visible }) =>
      [...(visible as { source: string }).source.matchAll(/'(\w+)' in current_user\.positions/g)].map(([, position]) => [position, item]));
    expect(named).toEqual([
      ['erp_production', 'nav_production_home'], ['erp_shop_floor', 'nav_to_do'], ['erp_accounts', 'nav_accounts_home'],
      ['erp_accounts_manager', 'nav_accounts_home'], ['erp_sales', 'nav_sales_home'], ['erp_purchasing', 'nav_purchasing_home'],
      ['erp_technician', 'nav_maintenance_home'], ['erp_maintenance_manager', 'nav_maintenance_home'],
      ['erp_quality_manager', 'nav_quality_home'], ['erp_inspector', 'nav_to_inspect'],
    ]);
  });

  it('a tile on Home or of production counts what the reader may see, and is refused to the others', async () => {
    const tiles = [...StockHome.widgets, ...ProductionHome.widgets];
    const seenBy = async (person: Person) => {
      const seen: string[] = [];
      for (const { id, dataset, dimensions = [], values, filter } of tiles) {
        const selection = { dimensions, measures: values, runtimeFilter: filter };
        const answer = await room.call(room.as(person), 'POST', '/analytics/dataset/query', { datasetName: dataset, selection });
        if (answer.ok) seen.push(id);
        else assert.equal(answer.status, 403, answer.message);
      }
      return seen.sort();
    };
    const everyone = ['expiring_batches', 'running_low'];
    const stock = ['count_again', 'draft_counts', 'draft_movements', ...everyone];
    // The clerk reads the differences in stock, and Accounts and its manager all: Home counts those in stock for them too. The reminder to close is the manager's.
    const differences = ['differences_of_stock'];
    // Rule 410 of docs/stages/07/design.md: who reads a document sees how many corrections of it wait.
    const [movements, traded, issues] = [['corrected_movements'], ['corrected_deliveries', 'corrected_receipts'], ['corrected_material_issues']];
    const corrected = [...movements, ...traded, ...issues];
    // Work orders and reports. Whoever only fetches materials reads no reports.
    const orders = ['orders_due', 'orders_late', 'orders_owing', 'orders_ready_to_finish', 'orders_reopened', 'orders_resting', 'orders_to_start'];
    const ofPieces = ['pieces_held', 'pieces_to_inspect', 'scrap_decided'];
    const outside = ['outside_work_late'];
    const making = [...orders, ...ofPieces, ...outside, 'scrap_by_reason'];
    // Who works with the plan, or sees it.
    const plan = ['plan_old', 'planning_failed', 'suggestions_to_make_late', 'suggestions_to_make_today'];
    expect(tiles.map(({ id }) => id).sort()).toEqual([...stock, ...corrected, ...differences, 'stock_not_closed', ...making, ...plan].sort());
    const TILES: Record<Role, string[]> = {
      employee: everyone, clerk: [...stock, ...differences, ...corrected, ...making], manager: [...stock, ...differences, 'stock_not_closed', ...corrected, ...making, ...plan], masterData: everyone, seesCosts: everyone,
      sales: [...everyone, ...traded, ...making], purchasing: [...everyone, ...traded, ...making, ...plan], production: [...everyone, ...traded, ...issues, ...making, ...plan], shopFloor: [...everyone, ...issues, ...making],
      fetchesMaterials: [...everyone, ...issues, ...orders, ...ofPieces, ...outside],
      // They see what was taken and brought back for a job.
      technician: ['draft_movements', ...movements, ...everyone], maintenanceManager: ['draft_movements', ...movements, ...everyone],
      // They read the movements that they bill.
      accounts: ['draft_movements', ...differences, ...movements, ...traded, ...everyone],
      // And the counts, to set a cost for what one found.
      accountsManager: [...stock, ...differences, ...movements, ...traded],
      // They see movements and work orders, and what was lost in making.
      inspector: ['draft_movements', ...corrected, ...everyone, ...making], qualityManager: ['draft_movements', ...corrected, ...everyone, ...making],
    };
    for (const [role, theirs] of Object.entries(TILES)) expect([role, await seenBy(role as Role)]).toEqual([role, theirs.sort()]);
  });
});
