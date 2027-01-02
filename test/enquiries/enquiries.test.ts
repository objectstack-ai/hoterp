import assert from 'node:assert/strict';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { StockHome } from '../../src/dashboards/stock-home.dashboard';
import { StockBalance } from '../../src/objects/stock-balance.object';
import { StockOnAPastDate } from '../../src/reports/stock-on-a-past-date.report';
import { StockBalanceViews } from '../../src/views/stock-balance.view';
import { countroom } from '../counts/countroom';
import { day, type Role } from '../fixtures/stock-company';
import { openStockroom } from '../movements/stockroom';

// The end states of the worked examples of docs/stages/01/examples.md, asked for as the screens ask: with the filter of the list, the
// related lists, the report and the tiles themselves, as the user who sees them.
describe('What the screens show', () => {
  let room: Awaited<ReturnType<typeof openStockroom>>;
  beforeAll(async () => {
    room = await openStockroom();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  afterEach(() => room.addsUp());

  const find = async (by: Role, object: string, where: unknown) => {
    const answer = await room.call(by, 'POST', `/data/${object}/query`, { where, limit: 100 });
    assert.ok(answer.ok, `${answer.status} ${answer.message}`);
    return answer.data.records as Record<string, any>[];
  };
  const idOf = (value: any) => value?.id ?? value;
  /** Rows of on hand as `{ 'DESK MAIN': 12 }`, those at zero included. */
  const placed = (rows: Record<string, any>[]) =>
    Object.fromEntries(rows.map(({ item, batch, warehouse, on_hand }) =>
      [[item, batch, warehouse].map((value) => room.codeOf(idOf(value))).filter(Boolean).join(' '), Number(on_hand)]));
  /** The list On Hand. */
  const onHandList = async (by: Role = 'employee') => {
    const [{ field, operator, value }] = StockBalanceViews.list!.filter as { field: string; operator: string; value: unknown }[];
    assert.equal(operator, 'not_equals');
    return placed(await find(by, 'erp_stock_balance', { [field]: { $ne: value } }));
  };
  /** The tab On Hand on the page of an item, a warehouse or a batch. */
  const onHandOf = async (page: 'item' | 'warehouse' | 'batch', code: string) =>
    placed(await find('employee', 'erp_stock_balance', { [page]: room.idOf(code), ...(StockBalance.fields[page] as any).relatedListFilter }));
  const ledgerList = async (by: Role = 'clerk') =>
    (await find(by, 'erp_stock_ledger', {})).map(({ item, warehouse, quantity }) => [room.codeOf(idOf(item)), room.codeOf(idOf(warehouse)), Number(quantity)]);

  const ask = (by: Role, datasetName: string | undefined, selection: Record<string, unknown>) =>
    room.call(by, 'POST', '/analytics/dataset/query', { datasetName, selection });
  /** Stock on a Past Date at the end of a day, or as it opens: without dates. */
  const stockOn = (date?: string, by: Role = 'clerk') => {
    const { dataset, rows: dimensions, values: measures, dateRange } = StockOnAPastDate;
    return ask(by, dataset, {
      dimensions, measures, ...(date ? { timeDimensions: [{ dimension: dateRange!.dimension, dateRange: ['2000-01-01', date] }] } : {}),
    });
  };
  const stockAt = async (date?: string) =>
    Object.fromEntries((await stockOn(date)).data.rows.map((row: any) => [`${row.item_code} ${row.warehouse}`, Number(row.quantity)]));
  const tile = async (id: string, by: Role = 'employee') => {
    const { dataset, values, filter } = StockHome.widgets.find((widget) => widget.id === id) as any;
    const answer = await ask(by, dataset, { dimensions: [], measures: values, runtimeFilter: filter });
    return answer.ok ? Number(answer.data.rows[0]?.[values[0]] ?? 0) : answer.status;
  };

  it('EX-01-10 Small amounts leave no crumbs: what is used up is not listed', async () => {
    for (let i = 0; i < 10; i++) await room.receive('MAIN', [{ item: 'OIL', quantity: 0.1 }]);
    expect(await onHandList()).toEqual({ 'OIL MAIN': 1 });
    await room.issue('MAIN', [{ item: 'OIL', quantity: 1 }]);
    expect(await onHandList()).toEqual({});
    expect(await onHandOf('item', 'OIL')).toEqual({});
    expect(await onHandOf('warehouse', 'MAIN')).toEqual({});
  });

  it('EX-01-13 Moving goods', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 20 }]);
    await room.moved({ type: 'transfer', from: 'MAIN', to: 'SHOP', lines: [{ item: 'DESK', quantity: 8 }] });
    expect(await onHandList()).toEqual({ 'DESK MAIN': 12, 'DESK SHOP': 8 });
    expect(await onHandOf('item', 'DESK')).toEqual({ 'DESK MAIN': 12, 'DESK SHOP': 8 });
    expect(await onHandOf('warehouse', 'SHOP')).toEqual({ 'DESK SHOP': 8 });
    expect(await stockAt()).toEqual({ 'DESK Main Warehouse': 12, 'DESK Shop': 8 });
    const rows = await ledgerList();
    expect(rows).toHaveLength(3);
    expect(rows).toEqual(expect.arrayContaining([['DESK', 'MAIN', 20], ['DESK', 'MAIN', -8], ['DESK', 'SHOP', 8]]));
  });

  it('EX-01-15 Stock is kept by batch', async () => {
    await room.batch('GLUE', 'L1');
    await room.batch('GLUE', 'L2');
    await room.receive('MAIN', [{ item: 'GLUE', batch: 'L1', quantity: 5 }, { item: 'GLUE', batch: 'L2', quantity: 7 }]);
    expect(await room.move({ type: 'receipt', to: 'MAIN', lines: [{ item: 'GLUE', quantity: 1 }] })).toMatchObject({ code: 'BATCH_MISSING' });
    expect(await room.move({ type: 'issue', from: 'MAIN', lines: [{ item: 'GLUE', batch: 'L1', quantity: 6 }] })).toMatchObject({ code: 'NOT_ENOUGH_STOCK' });
    await room.issue('MAIN', [{ item: 'GLUE', batch: 'L2', quantity: 6 }]);
    expect(await onHandList()).toEqual({ 'GLUE L1 MAIN': 5, 'GLUE L2 MAIN': 1 });
    expect(await onHandOf('batch', 'L2')).toEqual({ 'GLUE L2 MAIN': 1 });
    await room.issue('MAIN', [{ item: 'GLUE', batch: 'L2', quantity: 1 }]);
    expect(await onHandOf('batch', 'L2')).toEqual({});
    expect(await onHandOf('item', 'GLUE')).toEqual({ 'GLUE L1 MAIN': 5 });
  });

  it('EX-01-18 An issue dated back', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }], { date: day(-10) });
    await room.issue('MAIN', [{ item: 'DESK', quantity: 8 }], { date: day(-5) });
    await room.receive('MAIN', [{ item: 'DESK', quantity: 20 }], { date: day(-3) });
    const issue = (date: string) => room.move({ type: 'issue', from: 'MAIN', date, lines: [{ item: 'DESK', quantity: 5 }] });
    expect(await onHandList()).toEqual({ 'DESK MAIN': 22 });
    expect(await issue(day(-4))).toMatchObject({ code: 'NOT_ENOUGH_STOCK_THEN' });
    expect(await stockAt(day(-4))).toEqual({ 'DESK Main Warehouse': 2 });
    expect(await issue(day(-3))).toMatchObject({ ok: true });
    expect(await stockAt(day(-3))).toEqual({ 'DESK Main Warehouse': 17 });
    expect(await onHandList()).toEqual({ 'DESK MAIN': 17 });
    expect(await stockAt()).toEqual({ 'DESK Main Warehouse': 17 });
    // Before the first movement there was nothing.
    expect(await stockAt(day(-11))).toEqual({});
  });

  it('an item is shown by name and code, and a quantity with its unit', async () => {
    await room.receive('MAIN', [{ item: 'SCREW', quantity: 3, unit: 'XBX' }]);
    // With all goods on shelves there is a row for the shelf too, and no order between the two.
    const [balance, ...others] = await find('employee', 'erp_stock_balance', { shelf: null });
    expect(others).toEqual([]);
    expect(balance).toMatchObject({ name: 'SCREW · Main Warehouse · Screw', item_code: 'SCREW', unit: 'H87' });
    expect((await find('clerk', 'erp_stock_ledger', {}))[0]).toMatchObject({ item_code: 'SCREW', unit: 'H87' });
    expect((await stockOn()).data.rows).toEqual([{ item: 'Screw', item_code: 'SCREW', warehouse: 'Main Warehouse', unit: 'piece', quantity: 600 }]);
  });

  it('an employee sees what is on hand, but no ledger, no past stock and no movements', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 2 }]);
    expect(await onHandList('employee')).toEqual({ 'DESK MAIN': 2 });
    expect((await room.call('employee', 'POST', '/data/erp_stock_ledger/query', { where: {} })).status).toBe(403);
    expect((await stockOn(undefined, 'employee')).status).toBe(403);
    // The page leaves out a tile that is refused.
    expect(await tile('draft_movements')).toBe(403);
    expect(await tile('draft_counts')).toBe(403);
  });

  it('a count shows a clerk nothing of what the system held before it is posted', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }]);
    const counts = countroom(room);
    const { id } = await counts.loaded();
    await counts.enter(id, 'DESK', 9);
    // On Hand and the ledger are what they were, and no screen of these names the count.
    expect(await onHandList('clerk')).toEqual({ 'DESK MAIN': 10 });
    expect(await ledgerList()).toEqual([['DESK', 'MAIN', 10]]);
    expect(await tile('draft_counts', 'clerk')).toBe(1);
    const lines = await find('clerk', 'erp_stock_count_line', { stocktake: id });
    expect(lines.map(({ system_quantity = null, difference = null }) => [system_quantity, difference])).toEqual([[null, null]]);

    expect(await counts.postCount(id)).toMatchObject({ ok: true });
    expect(await onHandList('clerk')).toEqual({ 'DESK MAIN': 9 });
    expect(await ledgerList()).toEqual(expect.arrayContaining([['DESK', 'MAIN', 10], ['DESK', 'MAIN', -1]]));
    expect(await stockAt()).toEqual({ 'DESK Main Warehouse': 9 });
    expect(await tile('draft_counts', 'clerk')).toBe(0);
  });

  it('the overview of Stock lists the goods to be counted again with their count, also when none are left, until they are counted', async () => {
    const counts = countroom(room);
    const count = async (values: Record<string, unknown>, quantity: number) => {
      const { id, number } = await counts.startCount();
      expect(await counts.addLine(id, { ...values, counted_quantity: quantity })).toMatchObject({ ok: true });
      expect(await counts.postCount(id)).toMatchObject({ ok: true });
      return number;
    };
    const desk = { item: room.idOf('DESK') };
    const { dataset, dimensions, values, filter } = StockHome.widgets.find(({ id }) => id === 'count_again')!;
    const listed = async () => {
      const answer = await ask('clerk', dataset, { dimensions, measures: values, runtimeFilter: filter });
      assert.ok(answer.ok, answer.message);
      return (answer.data.rows as Record<string, any>[]).map((row) => {
        expect(Date.now() - Date.parse(row.last_counted)).toBeLessThan(60_000);
        return dimensions!.map((name) => row[name] ?? null);
      }).sort();
    };
    await room.batch('GLUE', 'L1');
    const glue = { item: 'GLUE', batch: 'L1' };
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }, { item: 'SCREW', quantity: 5 }, { ...glue, quantity: 3 }], { date: day(-5) });
    const [first, second] = [await count(desk, 10), await count({ item: room.idOf('GLUE'), batch: room.idOf('L1') }, 3)];
    expect(await listed()).toEqual([]);
    const lines = [{ item: 'DESK', quantity: 10 }, { item: 'SCREW', quantity: 5 }, { ...glue, quantity: 1 }];
    const late = await room.move({ type: 'issue', from: 'MAIN', date: day(-1), lines });
    expect(late).toMatchObject({ ok: true, data: { count_again: expect.stringContaining(`DESK @ MAIN (${first})`) } });
    expect(await listed()).toEqual([['Desk', null, 'Main Warehouse', first], ['Glue', 'L1', 'Main Warehouse', second]]);
    await count(desk, 0);
    expect(await listed()).toEqual([['Glue', 'L1', 'Main Warehouse', second]]);
  });

  it('the overview of Stock counts the drafts, what runs low and the batches in stock that expire within 30 days', async () => {
    expect(await tile('expiring_batches')).toBe(0);
    const batches = { SOON: 30, LATER: 31, TODAY: 0, GONE: -1, 'USED UP': 3, 'NEVER CAME': 3 };
    for (const [number, expires] of Object.entries(batches)) await room.batch('GLUE', number, day(expires));
    const glue = (batch: string, quantity: number) => ({ item: 'GLUE', batch, quantity });
    await room.receive('MAIN', ['SOON', 'LATER', 'TODAY', 'GONE', 'USED UP'].map((batch) => glue(batch, 2)));
    await room.issue('MAIN', [glue('USED UP', 2)]);
    // In two warehouses, and still one batch.
    await room.moved({ type: 'transfer', from: 'MAIN', to: 'SHOP', lines: [glue('SOON', 1)] });
    expect(await tile('expiring_batches')).toBe(2);

    await room.draft({ type: 'receipt', to: 'MAIN', lines: [] });
    expect(await tile('draft_movements', 'clerk')).toBe(1);
    expect(await tile('draft_counts', 'clerk')).toBe(0);
    expect(await tile('running_low')).toBe(0);
  });
});
