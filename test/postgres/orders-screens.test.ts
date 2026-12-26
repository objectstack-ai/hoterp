import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { onThisMachine } from '../kit/in-time';
import { PurchasingHome } from '../../src/dashboards/purchasing-home.dashboard';
import { SalesHome } from '../../src/dashboards/sales-home.dashboard';
import { PurchaseOrderLineViews } from '../../src/views/purchase-order-line.view';
import { SalesOrderLineViews } from '../../src/views/sales-order-line.view';
import { day, type Role } from '../fixtures/stock-company';
import { loadOrders, loadVolume } from '../fixtures/volume';
import { runGoods } from '../orders/goods/acts';
import { askOverMcp } from '../reverse/reversing';

let room: Awaited<ReturnType<typeof runGoods>>;
beforeAll(async () => {
  room = await runGoods();
});
afterAll(() => room?.close());

describe('What an AI agent may do with orders', () => {
  const ask = (by: Role, name: string, args: object = {}) => askOverMcp(room.app.origin, room.users[by], name, args);
  const run = (by: Role, objectName: string, actionName: string, { id }: { id: string }) => ask(by, 'run_action', { objectName, actionName, recordId: id });

  /** The buttons an agent is offered, and by whose agent they are found (docs/stages/02/design.md, *Roles* and *Screens*). */
  const OFFERED: Record<string, Role[]> = {
    erp_confirm_sales_order: ['sales'],
    erp_confirm_purchase_order: ['purchasing'],
    erp_deliver: ['clerk', 'manager', 'sales'],
    erp_receive: ['clerk', 'manager', 'purchasing'],
    // Sales posts a delivery that has only services. The button says itself what it is.
    erp_post_delivery: ['clerk', 'manager', 'sales'],
    erp_post_receipt: ['clerk', 'manager'],
  };
  it('finds the buttons its person may press, and no others', async () => {
    for (const by of ['employee', 'clerk', 'manager', 'sales', 'purchasing'] as const) {
      const offered = await ask(by, 'list_actions');
      const found = Object.keys(OFFERED).filter((action) => offered.includes(`${action}\\"`));
      expect([by, found]).toEqual([by, Object.keys(OFFERED).filter((action) => OFFERED[action].includes(by))]);
    }
  });

  it('presses none of them in the place of a person', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }]);
    const draft = await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 4 }] });
    const wanted = await room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 4 }] });
    const sold = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 4 }] });
    const bought = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 4 }] });
    const delivery = await room.draftGoods('sales', { with: 'NORTH', lines: [{ for: sold.lines[0], quantity: 1 }] });
    const receipt = await room.draftGoods('purchase', { with: 'MILL', lines: [{ for: bought.lines[0], quantity: 1 }] });
    const before = await room.rows('erp_stock_ledger', {});
    for (const [by, object, action, record] of [
      ['sales', 'erp_sales_order', 'erp_confirm_sales_order', draft],
      ['purchasing', 'erp_purchase_order', 'erp_confirm_purchase_order', wanted],
      ['clerk', 'erp_sales_order', 'erp_deliver', sold],
      ['clerk', 'erp_purchase_order', 'erp_receive', bought],
      ['clerk', 'erp_delivery', 'erp_post_delivery', delivery],
      ['clerk', 'erp_purchase_receipt', 'erp_post_receipt', receipt],
    ] as const) expect([action, await run(by, object, action, record)]).toEqual([action, expect.stringContaining('ACTION_CONFIRMATION_REQUIRED')]);
    const status = async (object: string, { id }: { id: string }) => (await room.rows(object, { id }))[0].status;
    expect([await status('erp_sales_order', draft), await status('erp_purchase_order', wanted)]).toEqual(['draft', 'draft']);
    expect([await status('erp_delivery', delivery), await status('erp_purchase_receipt', receipt)]).toEqual(['draft', 'draft']);
    expect((await room.rows('erp_delivery', {})).length + (await room.rows('erp_purchase_receipt', {})).length).toBe(2);
    expect(await room.rows('erp_stock_ledger', {})).toEqual(before);
  });

  it('reads the orders of its person, without a price that its person may not see', async () => {
    const { id, lines: [line] } = await room.confirmed('sales', { with: 'SOUTH', lines: [{ item: 'DESK', quantity: 1, price: 7319.25 }] });
    const query = (by: Role) => ask(by, 'query_records', { objectName: 'erp_sales_order_line', where: { sales_order: id } });
    expect(await query('sales')).toContain('7319.25');
    const seen = await query('clerk');
    expect(seen).toContain(line);
    expect(seen).not.toContain('7319');
    // Nor by asking for it by name, or by its largest.
    expect(await ask('clerk', 'query_records', { objectName: 'erp_sales_order_line', fields: ['id', 'price'], where: { price: { $gt: 7000 } } })).not.toContain(line);
    const largest = { objectName: 'erp_sales_order_line', aggregations: [{ function: 'max', field: 'price', alias: 'largest' }] };
    expect(await ask('sales', 'aggregate_records', largest)).toContain('7319.25');
    expect(await ask('clerk', 'aggregate_records', largest)).not.toContain('7319');
  });
});

// docs/stages/02/design.md, *Speed the stage is held to*: 100,000 order lines, of which 5,000 wait.
describe('The lists with 100,000 lines of sales orders and as many of purchase orders', () => {
  const LIMIT = 2_000;
  beforeAll(async () => {
    await loadVolume(room.app);
    await loadOrders(room.app);
    await loadPurchases();
  });

  /** The orders of `loadOrders` once more, bought. */
  const loadPurchases = async () => {
    const { query } = room.app.database;
    await query(`insert into erp_supplier (id, organization_id, created_by, updated_by, code, name, active)
      select 'volume-s', organization_id, created_by, updated_by, code, name, active from erp_customer where id = 'volume-c'`);
    await query(`insert into erp_purchase_order (id, organization_id, created_by, updated_by, order_number, supplier, order_date, currency, warehouse, status, delivered,
        revision, first_confirmed_at, last_line_number, created_at)
      select replace(id, 'volume-o', 'volume-p'), organization_id, created_by, updated_by, replace(order_number, 'VO', 'VP'), 'volume-s', order_date, currency, warehouse, status, delivered,
        revision, first_confirmed_at, last_line_number, created_at from erp_sales_order where id like 'volume-o%'`);
    await query(`insert into erp_purchase_order_line (id, organization_id, created_by, updated_by, purchase_order, supplier, line_number, item, warehouse, quantity, unit, base_unit,
        base_units_per_unit, base_quantity, price, discount, amount, expected_on, confirmed, ordered_quantity, delivered_quantity, returned_quantity, to_replace_quantity, open_quantity, billed_quantity)
      select replace(id, 'volume-ol', 'volume-pl'), organization_id, created_by, updated_by, replace(sales_order, 'volume-o', 'volume-p'), 'volume-s', line_number, item, warehouse, quantity, unit, base_unit,
        base_units_per_unit, base_quantity, price, discount, amount, promised_on, confirmed, ordered_quantity, delivered_quantity, returned_quantity, to_replace_quantity, open_quantity, billed_quantity
      from erp_sales_order_line where id like 'volume-ol%'`);
    await query('analyze');
  };

  /** Answers what a person gets, and holds the time it took to the limit. */
  const inTime = async (by: Role, method: 'GET' | 'POST', path: string, body?: unknown) => {
    const start = performance.now();
    const answer = await room.call(by, method, path, body);
    const took = performance.now() - start;
    expect(answer).toMatchObject({ ok: true });
    expect(took).toBeLessThan(onThisMachine(LIMIT));
    return answer.data;
  };
  const VIEWS = { erp_sales_order_line: SalesOrderLineViews, erp_purchase_order_line: PurchaseOrderLineViews };
  /** Opens a list as the console does: its columns, its filter and its order, the names of what the lines point at, and how many there are. */
  const opened = (object: keyof typeof VIEWS, view: string, narrowed: unknown[] = [], by: Role = 'clerk') => {
    const { columns, filter, sort } = (VIEWS[object].listViews as any)[view];
    const fields = columns.map(({ field }: { field: string }) => field);
    const parameters = new URLSearchParams({
      top: '50', select: ['id', ...fields].join(), populate: fields.filter((field: string) => /order$|customer|supplier|item|warehouse/.test(field)).join(),
      sort: sort.map(({ field }: { field: string }) => field).join(), filter: JSON.stringify([...filter.map(({ field, operator, value }: any) => [field, operator, value]), ...narrowed]),
    });
    return inTime(by, 'GET', `/data/${object}?${parameters}`);
  };

  it.each([
    ['To Deliver', 'erp_sales_order_line', 'to_deliver', 'promised_on'],
    ['Reserved', 'erp_sales_order_line', 'reserved', 'promised_on'],
    ['To Receive', 'erp_purchase_order_line', 'to_receive', 'expected_on'],
  ] as const)('%s opens within 2 seconds with the earliest date first, also narrowed to an item, and names what it lists', async (_, object, view, date) => {
    const { records, total } = await opened(object, view);
    expect([records.length, total]).toEqual([50, 5_000 + (await waiting(object, view))]);
    expect(records.map((line: any) => line[date])).toEqual(records.map((line: any) => line[date]).sort());
    expect(records.at(-1).item).toMatchObject({ name: expect.stringContaining('Volume item') });
    const one = await opened(object, view, [['item', '=', 'volume-i77']]);
    expect(one.records.map(({ id }: { id: string }) => id)).toEqual([view === 'to_receive' ? 'volume-pl4-17' : 'volume-ol4-17']);
  });
  /** What the tests above have left in a list. */
  const waiting = async (object: string, view: string) =>
    (await room.rows(object, {})).filter((line) => !line.id.startsWith('volume') && Number(line[view === 'reserved' ? 'reserved_quantity' : 'open_quantity']) > 0).length;

  it('lines without a date come last', async () => {
    const undated = await room.confirmed('sales', { with: 'NORTH', order_date: day(-30), lines: [{ item: 'OIL', quantity: 1, promised_on: null }] });
    const dated = await room.confirmed('sales', { with: 'NORTH', order_date: day(-30), lines: [{ item: 'OIL', quantity: 1, promised_on: day(300) }] });
    const { records } = await opened('erp_sales_order_line', 'to_deliver', [['item', '=', room.idOf('OIL')]]);
    expect(records.map(({ id }: { id: string }) => id)).toEqual([...dated.lines, ...undated.lines]);
  });

  it.each([['Sales', SalesHome, 'sales'], ['Purchasing', PurchasingHome, 'purchasing']] as const)('the overview of %s counts within 2 seconds', async (_, { widgets }, by) => {
    const queries = widgets.map(({ dataset, dimensions = [], values, filter }: any) => ({ datasetName: dataset, selection: { dimensions, measures: values, runtimeFilter: filter } }));
    const answer = await inTime(by, 'POST', '/analytics/dataset/query/batch', { queries });
    expect(JSON.stringify(answer)).not.toMatch(/error/i);
  });

  it('Stock by Warehouse answers within 2 seconds for an item among them', async () => {
    const { stock } = await inTime('sales', 'POST', '/actions/erp_item/erp_stock_by_warehouse/volume-i77', { params: {} });
    // 100 on hand everywhere; in W5 one line wants 150 and holds the 100, and 150 are on order.
    expect(stock.find(({ warehouse }: { warehouse: string }) => warehouse === 'W5')).toMatchObject({ on_hand: 100, usable: 100, reserved: 100, free: 0, on_order: 150, projected: 100 });
  });
});
