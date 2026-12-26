import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import config from '../../objectstack.config';
import { demoCompany } from '../../src/data';
import { ProductionHome } from '../../src/dashboards/production.dashboard';
import { MaterialsUsedAgainstPlanned, MinutesUsedAgainstPlanned } from '../../src/reports/used-against-planned.report';
import { MaterialIssueViews } from '../../src/views/material-issue.view';
import { ProductionReportViews } from '../../src/views/production-report.view';
import { WorkOrderMaterialViews } from '../../src/views/work-order-material.view';
import { WorkOrderOperationViews } from '../../src/views/work-order-operation.view';
import { WorkOrderViews } from '../../src/views/work-order.view';
import { day } from '../fixtures/stock-company';
import { openFloor } from './reports/floor';

// The workshop of Maple Lane Furniture as a new installation shows it: docs/stages/04/design.md, *Demo data*. That each of its numbers is what the buttons write is
// tested where they come from: test/mixed/demo.test.ts plays the orders of the past, and work-orders, issues and reports beside this file enter what waits.
type Row = Record<string, any>;
const staff = { object: 'sys_user', externalId: 'email', records: config.demoStaff!.map(({ name, email }) => ({ name, email })) };
const open = async () => {
  const floor = await openFloor({ ...config, data: [staff, ...demoCompany] } as typeof config);
  for (const [object, code] of Object.entries({ erp_item: 'code', erp_warehouse: 'code', erp_batch: 'batch_number' })) for (const row of await floor.rows(object)) floor.know(row[code], row.id);
  return floor;
};
let shop: Awaited<ReturnType<typeof open>>;
beforeAll(async () => {
  shop = await open();
});
afterAll(() => shop?.close());

/** As the page asks for a tile or a report. */
const asked = async ({ dataset, dimensions = [], values, filter }: { dataset: string; dimensions?: string[]; values: string[]; filter: unknown }): Promise<Row[]> => {
  const { ok, data, message } = await shop.call('production', 'POST', '/analytics/dataset/query', { datasetName: dataset, selection: { dimensions, measures: values, runtimeFilter: filter } });
  expect(message).toBeUndefined();
  expect(ok).toBe(true);
  return data.rows;
};
const widget = (id: string) => ProductionHome.widgets.find((widget) => widget.id === id) as any;
const tile = async (id: string) => Number((await asked(widget(id)))[0]?.[widget(id).values[0]] ?? 0);

/** The rows that a list shows, by the filter of its view. */
const MEANS: Record<string, (value: unknown) => unknown> = { equals: (value) => value, greater_than: (value) => ({ $gt: value }), is_null: () => null, is_not_null: () => ({ $ne: null }) };
const listed = ({ data, filter = [] }: Row): Promise<Row[]> =>
  shop.rows(data.object, Object.fromEntries(filter.map(({ field, operator, value }: Row) => [field, MEANS[operator](value)])));

describe('The workshop of the demo company', () => {
  it('has bills for six products, the desk in two versions and one desk with a tabletop that has a bill of its own', async () => {
    const bills = await shop.rows('erp_bill_of_materials');
    expect(new Set(bills.map(({ item }) => shop.codeOf(item))).size).toBe(6);
    expect(bills.filter(({ item }) => shop.codeOf(item) === 'DSK-120').map(({ version }) => Number(version)).sort()).toEqual([1, 2]);
    expect(bills).toHaveLength(7);
    const parts = await shop.rows('erp_bill_of_materials_line', { bill: bills.find(({ item }) => shop.codeOf(item) === 'DSK-180')!.id });
    expect(parts.map(({ item }) => shop.codeOf(item))).toContain('TOP-180');
    expect(await shop.rows('erp_work_center')).toHaveLength(4);
  });

  it('has 15 work orders in every state, whose numbers agree with their documents, the stock and the ledger', async () => {
    const orders = await shop.rows('erp_work_order');
    const states = orders.map(({ status, reopened_at }) => (reopened_at ? 'being changed' : status));
    expect(['draft', 'being changed', 'released', 'finished', 'cancelled'].map((state) => states.filter((found) => found === state).length)).toEqual([3, 1, 6, 4, 1]);
    await shop.addsUp();
    await shop.workAddsUp();
  });

  it('counts something on every tile of the overview', async () => {
    // The two of this week depend on the day of the week. One order is late, one reopened, one made in full, one left alone for 21 days, and one owes a roll of film.
    // Of the tops one waits for the inspector and one is held.
    expect(await tile('orders_to_start')).toBeGreaterThan(0);
    expect(await tile('orders_due')).toBeGreaterThan(0);
    const others = ['orders_late', 'orders_reopened', 'orders_ready_to_finish', 'orders_resting', 'orders_owing', 'pieces_to_inspect', 'pieces_held'];
    expect(await Promise.all(others.map(tile))).toEqual([1, 1, 1, 1, 1, 1, 1]);
    // A desk that the machine spoilt and a chair with a crack in the wood. The chair that was made again is longer ago.
    const scrap = await asked(widget('scrap_by_reason'));
    expect(scrap.map(({ scrap_reason, scrapped }) => [scrap_reason, Number(scrapped)]).sort()).toEqual([['Machine', 1], ['Material', 1]]);
    // And a top that was too short.
    const decided = await asked(widget('scrap_decided'));
    expect(decided.map((row) => [row.reason, Number(row[widget('scrap_decided').values[0]])])).toEqual([['Work', 1]]);
    // It does not plan yet and gives no work outside: src/data/planning/ and src/data/outside/ are empty.
    const nothingYet = ['outside_work_late', 'suggestions_to_make_today', 'suggestions_to_make_late', 'plan_old', 'planning_failed'];
    expect(await Promise.all(nothingYet.map(tile))).toEqual([0, 0, 0, 0, 0]);
    expect(ProductionHome.widgets).toHaveLength(others.length + 4 + nothingYet.length);
  });

  it('has a row on every list', async () => {
    const lists = [WorkOrderViews, WorkOrderOperationViews, WorkOrderMaterialViews, MaterialIssueViews, ProductionReportViews].flatMap(({ list, listViews }) => [list, ...Object.values(listViews ?? {})]) as Row[];
    expect(lists.length).toBeGreaterThan(12);
    // Outside work comes to the demo company with card 11 of stage 5. When a list of it has a row, this exception goes.
    const outside = Object.entries(WorkOrderOperationViews.listViews ?? {}).filter(([name]) => name.startsWith('outside_')).map(([, list]) => list as Row);
    expect(outside).toHaveLength(4);
    for (const list of outside) expect((await listed(list)).length, `${list.label}`).toBe(0);
    for (const list of lists.filter((one) => !outside.includes(one))) expect((await listed(list)).length, `${list.data.object} ${list.label}`).toBeGreaterThan(0);
  });

  it('holds the materials of the tops as Reserve does, for the one that has to be sawn again', async () => {
    const [{ id }] = await shop.rows('erp_work_order', { note: 'For the next series of the big desk.' });
    const held = async () => Object.fromEntries((await shop.rows('erp_work_order_material', { work_order: id })).map(({ item, reserved_quantity }) => [shop.codeOf(item), Number(reserved_quantity)]));
    const loaded = { 'BRD-OAK-18': 1, 'EDG-OAK-22': 5.67, 'GLU-WOOD': 0, 'OIL-NAT': 1.25 };
    expect(await held()).toEqual(loaded);
    for (const action of ['erp_free_materials', 'erp_reserve_materials']) expect(await shop.press('erp_work_order', action, id, 'production')).toMatchObject({ ok: true });
    expect(await held()).toEqual(loaded);
  });

  it('compares what the finished orders have used with what was planned', async () => {
    for (const { dataset, rows, values, runtimeFilter } of [MaterialsUsedAgainstPlanned, MinutesUsedAgainstPlanned] as any[]) {
      const found = await asked({ dataset, dimensions: rows, values, filter: { ...runtimeFilter, finished_on: { $gte: day(-30) } } });
      expect([...new Set(found.map(({ order_number }) => order_number))].sort(), dataset).toEqual(['WO-000001', 'WO-000002', 'WO-000003', 'WO-000004']);
      expect(found.some(({ more }) => Number(more) > 0), dataset).toBe(true);
    }
  });

  it('follows a batch of glue into desks that were sold', async () => {
    const pressed = async (action: string, batch: string) => {
      const { ok, message, data } = await shop.press('erp_batch', action, shop.idOf(batch), 'production');
      expect(message).toBeUndefined();
      expect(ok).toBe(true);
      return data.result ?? data;
    };
    const where = await pressed('erp_where_did_it_go', 'WG-215');
    // The second can of the chairs, the big desks, and the chairs that are made in full.
    expect([...new Set(where.orders.map(({ order }: Row) => order))].sort()).toEqual(['WO-000001', 'WO-000004', 'WO-000006']);
    expect(where.sold).toEqual([expect.objectContaining({ party: 'Hollis Dental Practice', batch: 'WO-000004', quantity: '3' })]);
    const what = await pressed('erp_what_is_in_it', 'WO-000004');
    expect(JSON.stringify(what)).toContain('WG-215');
  });

  it('lets the order that owes a roll of film be settled and finished', async () => {
    const [{ id }] = await listed(WorkOrderViews.listViews!.ready_to_finish as Row);
    expect(await shop.tryFinish(id)).toMatchObject({ ok: false });
    await shop.did(id, 30, 0); // no pieces: it takes what is owed
    expect(await tile('orders_owing')).toBe(0);
    expect(await shop.tryFinish(id)).toMatchObject({ ok: true });
    await shop.addsUp();
    await shop.workAddsUp();
  });
});
