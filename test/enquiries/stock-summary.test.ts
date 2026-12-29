import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import config from '../fixtures/config';
import { openClosing } from '../costs/closing-room';
import type { Role } from '../fixtures/stock-company';
import { issueRoom } from '../making/issues/issues';
import { workshop } from '../making/workshop';
import { DECEMBER, NOVEMBER, PAGES, summaries, type Period } from './summary-room';

/** Part 7A of docs/stages/07/design.md, with the dates of its examples. The numbers are those of examples.md. */
describe('The stock summary by period', () => {
  const open = async () => {
    const room = await openClosing();
    const shop = { ...room, ...workshop(room as never) };
    return { ...shop, ...issueRoom(shop as never), ...summaries(room), issue: room.issue };
  };
  let room: Awaited<ReturnType<typeof open>>;
  beforeAll(async () => {
    room = await open();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.start());
  afterEach(async () => {
    vi.useRealTimers();
    await room.addsUp();
  });

  const on = (day: string) => `2026-${day}`;
  const receive = (day: string, item: string, quantity: number, unit_cost?: number, others: Record<string, unknown> = {}, line: Record<string, unknown> = {}) =>
    room.receive('MAIN', [{ item, quantity, ...(unit_cost !== undefined && { unit_cost }), ...line }], { date: on(day), ...others });
  const issue = (day: string, item: string, quantity: number, others: Record<string, unknown> = {}, line: Record<string, unknown> = {}) =>
    room.issue('MAIN', [{ item, quantity, ...line }], { date: on(day), ...others });
  const toShop = (day: string, item: string, quantity: number, line: Record<string, unknown> = {}) =>
    room.moved({ type: 'transfer', from: 'MAIN', to: 'SHOP', date: on(day), lines: [{ item, quantity, ...line }] });
  const reverse = async (movement: { id: string }, day: string) =>
    expect(await room.press('erp_stock_movement', 'erp_reverse_movement', movement.id, 'manager', { movement_date: on(day) })).toMatchObject({ ok: true });
  /** A count refuses to look past what was posted after it, so everything around one is entered on its own day. */
  const itIs = (day: string) => vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${on(day)}T12:00:00Z`) });
  const counted = async (day: string, item: string, quantity: number) => {
    itIs(day);
    const { id } = await room.loaded('MAIN');
    await room.enter(id, item, quantity);
    const posted = await room.postCount(id);
    expect(posted.ok, posted.message).toBe(true);
  };
  /** EX-07-01, without the delivery of December. */
  const october = async () => {
    await receive('10-10', 'DESK', 20, 100, { reason: 'opening_stock' });
    const sale = await room.sold(30);
    const deliver = (day: string, quantity: number) => room.delivered({ with: 'NORTH', date: on(day), lines: [{ for: sale.line, quantity }] });
    await deliver('10-25', 4);
    await receive('11-03', 'DESK', 10, 130);
    const delivery = await deliver('11-10', 6);
    await room.cameBack('sales', delivery, { ...room.some(delivery, 1), date: on('11-12') });
    await issue('11-15', 'DESK', 1, { reason: 'scrap' });
    await toShop('11-20', 'DESK', 5);
    return deliver;
  };
  const example1 = async () => {
    const deliver = await october();
    await deliver('12-02', 3);
    return deliver;
  };
  const both = async (period: Period) => [await room.lines('summary', period), await room.lines('cost', period)];

  it('EX-07-01, EX-07-02, EX-07-03: a month in quantities, at cost and by warehouse', async () => {
    await example1();
    await room.valued();
    expect(await room.lines('summary', NOVEMBER)).toEqual({ DESK: { at_start: 16, bought: 10, sold: 5, other_out: 1, at_end: 20 } });
    expect(await room.lines('summary', DECEMBER)).toEqual({ DESK: { at_start: 20, sold: 3, at_end: 17 } });
    expect(await room.lines('cost', NOVEMBER)).toEqual({ DESK: {
      quantity_at_start: 16, value_at_start: 1600, quantity_in: 10, value_in: 1300, quantity_out: 6, value_out: 669.23, quantity_at_end: 20, value_at_end: 2230.77,
    } });
    expect(await room.lines('cost', DECEMBER)).toEqual({ DESK: { quantity_at_start: 20, value_at_start: 2230.77, quantity_out: 3, value_out: 334.62, quantity_at_end: 17, value_at_end: 1896.15 } });
    expect(await room.lines('warehouse', NOVEMBER)).toEqual({
      'DESK Main Warehouse': { at_start: 16, bought: 10, sold: 5, other_out: 1, moved_out: 5, at_end: 15 },
      'DESK Shop': { moved_in: 5, at_end: 5 },
    });
  });

  it('EX-07-04: a receipt reversed in the next month', async () => {
    await reverse(await receive('11-20', 'BOARD', 10, 50), '12-02');
    await room.valued();
    expect(await both(NOVEMBER)).toEqual([{ BOARD: { bought: 10, at_end: 10 } }, { BOARD: { quantity_in: 10, value_in: 500, quantity_at_end: 10, value_at_end: 500 } }]);
    expect(await both(DECEMBER)).toEqual([{ BOARD: { at_start: 10, bought: -10 } }, { BOARD: { quantity_at_start: 10, value_at_start: 500, quantity_in: -10, value_in: -500 } }]);
  });

  it('EX-07-05: the bill comes later and is higher', async () => {
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 10, price: 100 }] });
    await room.received({ with: 'MILL', date: on('11-05'), lines: [{ for: order.lines[0], quantity: 10 }] });
    await issue('11-10', 'DESK', 4);
    await room.billed(0, [{ order_line: order.lines[0], quantity: 10, price: 110 }], { bill_date: on('12-02') });
    await room.valued();
    expect(await room.lines('cost', DECEMBER)).toEqual({ DESK: { quantity_at_start: 6, value_at_start: 600, value_in: 100, value_out: 40, quantity_at_end: 6, value_at_end: 660 } });
    expect(await room.open('cost', DECEMBER)).toBe(8);
  });

  it('EX-07-06: counts, and the reason other', async () => {
    itIs('10-05');
    await receive('10-05', 'BOARD', 10, 10, { reason: 'opening_stock' });
    await counted('11-05', 'BOARD', 12);
    await counted('11-08', 'BOARD', 9);
    vi.useRealTimers();
    await reverse(await receive('11-09', 'BOARD', 4, undefined, { reason: 'other', note: 'Found in the yard' }), '11-10');
    await room.valued();
    expect(await both(NOVEMBER)).toEqual([
      { BOARD: { at_start: 10, other_in: 2, other_out: 3, at_end: 9 } },
      { BOARD: { quantity_at_start: 10, value_at_start: 100, quantity_in: 2, value_in: 20, quantity_out: 3, value_out: 30, quantity_at_end: 9, value_at_end: 90 } },
    ]);
  });

  /** EX-07-07. */
  const making = async () => {
    await receive('10-01', 'BOARD', 30, 5, { reason: 'opening_stock' });
    const { id: order } = await room.draftWorkOrder({ product: 'DESK', quantity: 10 });
    expect(await room.press('erp_work_order', 'erp_release_work_order', order, 'production')).toMatchObject({ ok: true });
    await room.issued(order, [{ item: 'BOARD', quantity: 12 }], { date: on('11-04') });
    await issue('11-05', 'BOARD', 4, { reason: 'own_use' });
    await room.returned(order, [{ item: 'BOARD', quantity: 2 }], { date: on('11-09') });
    await receive('11-10', 'BOARD', 1, undefined, { reason: 'brought_back' });
  };
  it('EX-07-07: making, and two ways of bringing back', async () => {
    await making();
    await room.valued();
    expect(await both(NOVEMBER)).toEqual([
      { BOARD: { at_start: 30, other_in: 1, used_in_making: 10, other_out: 4, at_end: 17 } },
      { BOARD: { quantity_at_start: 30, value_at_start: 150, quantity_in: 1, value_in: 5, quantity_out: 14, value_out: 70, quantity_at_end: 17, value_at_end: 85 } },
    ]);
  });

  it('EX-07-08: which items are listed', async () => {
    const [A, B, C, D, E] = ['DESK', 'TOP', 'SCREW', 'BOARD', 'LEG'];
    await receive('10-12', A, 5);
    await receive('11-03', C, 4);
    await issue('11-09', C, 4);
    await receive('10-12', D, 6);
    await issue('10-20', D, 6);
    await reverse(await receive('11-04', E, 7), '11-05');
    const lines = await room.lines('summary', NOVEMBER);
    expect(lines).toEqual({ [A]: { at_start: 5, at_end: 5 }, [C]: { bought: 4, sold: 4 } });
    expect(lines).not.toHaveProperty(B);
    // In the order of the item codes.
    expect((await room.answered('summary', NOVEMBER, 'manager')).rows.map(({ item_code }) => item_code)).toEqual([A, C]);
  });

  it('EX-07-09: it agrees with the month in figures', async () => {
    await october();
    await making();
    await room.closedThrough(on('10-31'));
    await room.closedThrough(on('11-30'));
    expect(await room.totals(NOVEMBER)).toEqual({
      value_at_start: 1750, value_in: 1305, value_out: 739.23, value_at_end: 2315.77,
      notAdded: { quantity_at_start: 'unit', quantity_in: 'unit', quantity_out: 'unit', quantity_at_end: 'unit' },
    });
    const { stock } = (await room.months())[1];
    expect(stock).toMatchObject({ start: '1750.00', end: '2315.77' });
    expect(stock.changes).toEqual({ bought: '1300.00', sold: '-557.69', scrap: '-111.54', own_use: '-20.00', brought_back: '5.00', production: '-50.00' });
  });

  it('EX-07-10, EX-07-15: entered late, and without a first day', async () => {
    const deliver = await example1();
    await room.valued();
    const through: Period = [null, on('11-30')];
    expect(await both(through)).toEqual([
      { DESK: { bought: 10, other_in: 20, sold: 9, other_out: 1, at_end: 20 } },
      { DESK: { quantity_in: 30, value_in: 3300, quantity_out: 10, value_out: 1069.23, quantity_at_end: 20, value_at_end: 2230.77 } },
    ]);
    await deliver('11-28', 2);
    await room.valued();
    expect(await both(NOVEMBER)).toEqual([
      { DESK: { at_start: 16, bought: 10, sold: 7, other_out: 1, at_end: 18 } },
      { DESK: { quantity_at_start: 16, value_at_start: 1600, quantity_in: 10, value_in: 1300, quantity_out: 8, value_out: 892.31, quantity_at_end: 18, value_at_end: 2007.69 } },
    ]);
    expect(await both(DECEMBER)).toEqual([
      { DESK: { at_start: 18, sold: 3, at_end: 15 } },
      { DESK: { quantity_at_start: 18, value_at_start: 2007.69, quantity_out: 3, value_out: 334.62, quantity_at_end: 15, value_at_end: 1673.07 } },
    ]);
  });

  it('EX-07-11: by batch', async () => {
    await room.batch('GLUE', 'B1');
    await room.batch('GLUE', 'B2');
    await receive('10-08', 'GLUE', 5, 8, {}, { batch: 'B1' });
    await receive('11-10', 'GLUE', 8.5, 8, {}, { batch: 'B2' });
    await issue('11-12', 'GLUE', 3, {}, { batch: 'B1' });
    await toShop('11-13', 'GLUE', 2, { batch: 'B2' });
    await receive('11-14', 'BOARD', 5, 8);
    const { rows } = await room.answered('batch', NOVEMBER, 'manager');
    expect(rows.map(({ item_code, batch }) => `${item_code} ${batch}`)).toEqual(['GLUE B1', 'GLUE B2']);
    expect(await room.lines('batch', NOVEMBER)).toEqual({ 'GLUE B1': { at_start: 5, sold: 3, at_end: 2 }, 'GLUE B2': { bought: 8.5, at_end: 8.5 } });
    expect(await room.open('batch', NOVEMBER)).toBe(16);
  });

  it('EX-07-12: another unit, and no total of quantities', async () => {
    await receive('11-06', 'SCREW', 2, 1, {}, { unit: 'XBX' });
    await issue('11-07', 'SCREW', 30);
    const { rows } = await room.answered('summary', NOVEMBER, 'clerk');
    expect(rows).toMatchObject([{ item_code: 'SCREW', unit: 'piece' }]);
    expect(await room.lines('summary', NOVEMBER)).toEqual({ SCREW: { bought: 400, sold: 30, at_end: 370 } });
    // Only a summary asks for a total.
    expect([PAGES.summary.type, PAGES.warehouse.type, PAGES.batch.type]).toEqual(['tabular', 'tabular', 'tabular']);
  });

  it('EX-07-13: freight', async () => {
    const receipt = await receive('11-05', 'DESK', 10, 100);
    await issue('11-08', 'DESK', 4);
    const [{ id: movement_line }] = await room.rows('erp_stock_movement_line', { stock_movement: receipt.id });
    const entry = await room.entered({ kind: 'added_cost', amount: 50, entry_date: on('11-20') }, [{ movement_line }]);
    expect(await room.postEntry(entry)).toMatchObject({ ok: true });
    await room.closedThrough(on('11-30'));
    expect(await room.lines('cost', NOVEMBER)).toEqual({ DESK: { quantity_in: 10, value_in: 1050, quantity_out: 4, value_out: 420, quantity_at_end: 6, value_at_end: 630 } });
    expect((await room.months())[0].stock).toMatchObject({ changes: { bought: '1000.00', added_cost: '50.00', sold: '-420.00' }, end: '630.00' });
  });

  it('EX-07-14: sent back to the supplier', async () => {
    await receive('10-20', 'BOARD', 10, 10);
    await issue('11-06', 'BOARD', 3, { reason: 'returned_to_supplier' });
    await room.valued();
    expect(await both(NOVEMBER)).toEqual([
      { BOARD: { at_start: 10, bought: -3, at_end: 7 } },
      { BOARD: { quantity_at_start: 10, value_at_start: 100, quantity_in: -3, value_in: -30, quantity_at_end: 7, value_at_end: 70 } },
    ]);
  });

  it('EX-07-16: who sees what', async () => {
    const entries = config.apps!.flatMap(({ areas }) => areas!).flatMap(({ navigation }) => navigation as any[]).flatMap((entry) => [entry, ...(entry.children ?? [])]);
    const has = async (...roles: Role[]) => {
      // Whoever holds several positions may do what any of them may.
      const mine = await Promise.all(roles.map(async (role) => (await room.call(role, 'GET', '/auth/me/permissions')).data.objects));
      const may = (object: string, right: string) => mine.some((objects) => objects[object]?.[right] === true || objects['*']?.[right] === true);
      return Object.values(PAGES).map(({ name, dataset }) => {
        const { visible } = entries.find(({ reportName }) => reportName === name);
        const source = typeof visible === 'object' ? visible.source : visible;
        const asked = [...source.matchAll(/current_user\.can\('(\w+)', 'read'\)/g)].map(([, object]) => object);
        expect(source.replaceAll(/current_user\.can\('\w+', 'read'\)/g, 'can')).toMatch(/^can( && can)*$/);
        const seen = asked.every((object) => may(object, 'allowRead'));
        const base = config.datasets!.find((one) => one.name === dataset)!.object;
        return !seen ? '-' : may(base, 'allowExport') ? 'exports' : 'reads';
      }).join(' ');
    };
    const three = 'reads reads reads';
    for (const role of ['clerk', 'production'] as const) {
      expect(await has(role), role).toBe(`${three} -`);
      expect(await has(role, 'seesCosts'), role).toBe(`${three} reads`);
    }
    expect(await has('manager')).toBe('exports exports exports exports');
    for (const role of ['accounts', 'accountsManager'] as const) expect(await has(role), role).toBe(`${three} exports`);
    for (const roles of [['sales'], ['purchasing'], ['employee'], ['sales', 'seesCosts'], ['purchasing', 'seesCosts']] as Role[][]) expect(await has(...roles), roles.join()).toBe('- - - -');
    // The server answers nobody else either.
    await receive('11-05', 'DESK', 10, 100);
    for (const page of ['summary', 'warehouse', 'batch'] as const) for (const role of ['sales', 'purchasing', 'employee'] as const) expect((await room.ask(page, NOVEMBER, role)).ok, `${role} ${page}`).toBe(false);
    for (const role of ['clerk', 'production', 'sales', 'seesCosts'] as const) expect((await room.ask('cost', NOVEMBER, role)).ok, role).toBe(false);
    for (const role of ['clerk', 'production', 'accounts', 'accountsManager'] as const) expect(await room.lines('summary', NOVEMBER, role), role).toEqual({ DESK: { bought: 10, at_end: 10 } });
  });

  it('EX-07-17: a delivery and a transfer reversed in the next month', async () => {
    await receive('10-10', 'DESK', 20, 100, { reason: 'opening_stock' });
    const sale = await room.sold(6);
    const delivery = await room.delivered({ with: 'NORTH', date: on('11-10'), lines: [{ for: sale.line, quantity: 6 }] });
    const transfer = await toShop('11-20', 'DESK', 5);
    expect(await room.reverseGoods('sales', delivery, { delivery_date: on('12-02') })).toMatchObject({ ok: true });
    await reverse(transfer, '12-03');
    await room.valued();
    expect(await both(DECEMBER)).toEqual([
      { DESK: { at_start: 14, sold: -6, at_end: 20 } },
      { DESK: { quantity_at_start: 14, value_at_start: 1400, quantity_out: -6, value_out: -600, quantity_at_end: 20, value_at_end: 2000 } },
    ]);
    expect(await room.lines('warehouse', DECEMBER)).toEqual({
      'DESK Main Warehouse': { at_start: 9, sold: -6, moved_out: -5, at_end: 20 },
      'DESK Shop': { at_start: 5, moved_in: -5 },
    });
    expect(await room.open('warehouse', DECEMBER)).toBe(20);
  });

  it('EX-07-18: made, without a cost', async () => {
    await receive('11-06', 'BOARD', 4, undefined, { reason: 'made' });
    await issue('11-07', 'BOARD', 1, { reason: 'sample' });
    await room.valued();
    expect(await both(NOVEMBER)).toEqual([{ BOARD: { made: 4, other_out: 1, at_end: 3 } }, { BOARD: { quantity_in: 4, quantity_out: 1, quantity_at_end: 3 } }]);
    expect((await room.rows('erp_item_cost', { cost_missing: true })).map(({ item }) => room.codeOf(item))).toEqual(['BOARD']);
  });

  it('EX-07-19: before the costing job has run', async () => {
    const deliver = await october();
    await room.valued();
    await deliver('12-02', 3);
    expect(await both(DECEMBER)).toEqual([
      { DESK: { at_start: 20, sold: 3, at_end: 17 } },
      { DESK: { quantity_at_start: 20, value_at_start: 2230.77, quantity_at_end: 20, value_at_end: 2230.77 } },
    ]);
    await room.valued();
    expect(await room.lines('cost', DECEMBER)).toEqual({ DESK: { quantity_at_start: 20, value_at_start: 2230.77, quantity_out: 3, value_out: 334.62, quantity_at_end: 17, value_at_end: 1896.15 } });
  });

  it('EX-07-20: the days the wrong way round', async () => {
    await receive('10-05', 'DESK', 20, 10);
    for (const page of ['summary', 'warehouse', 'batch', 'cost'] as const) {
      const answer = await room.ask(page, [on('12-31'), on('12-01')], 'manager');
      expect(answer.ok, page).toBe(false);
      expect(answer.message, page).toMatch(/2026-12-31.*2026-12-01/);
    }
  });

  it('a number opens the ledger rows behind it, on every page', async () => {
    await october();
    await making();
    await room.valued();
    for (const [page, numbers] of [['summary', 16], ['warehouse', 30], ['cost', 16]] as const) expect(await room.open(page, NOVEMBER), page).toBe(numbers);
  });

  it('is narrowed to an item, a group or a warehouse', async () => {
    const { id: item_group } = await room.create('masterData', 'erp_item_group', { name: 'Furniture' });
    expect(await room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf('DESK')}`, { item_group })).toMatchObject({ ok: true });
    await receive('11-05', 'DESK', 10, 100);
    await receive('11-05', 'BOARD', 3, 10);
    await toShop('11-06', 'DESK', 4);
    await room.valued();
    expect(Object.keys(await room.lines('summary', NOVEMBER, 'clerk', { item: { $in: [room.idOf('BOARD')] } }))).toEqual(['BOARD']);
    for (const page of ['summary', 'cost'] as const) expect(Object.keys(await room.lines(page, NOVEMBER, 'manager', { 'item.item_group': { $in: [item_group] } })), page).toEqual(['DESK']);
    expect(Object.keys(await room.lines('warehouse', NOVEMBER, 'clerk', { warehouse: { $in: [room.idOf('SHOP')] } }))).toEqual(['DESK Shop']);
  });

  it('each page opens with the current month, and is narrowed by what the design says', () => {
    const narrowed = Object.fromEntries(Object.entries(PAGES).map(([page, { dateRange, userFilters }]) => [page, [dateRange?.defaultRange, ...(userFilters?.dimensions ?? [])]]));
    const [month, item, group] = ['this_month', 'item', 'item_group'];
    expect(narrowed).toEqual({ summary: [month, item, group], warehouse: [month, item, group, 'warehouse'], batch: [month, item, group], cost: [month, item, group] });
  });
});
