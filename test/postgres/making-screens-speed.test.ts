import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { onThisMachine } from '../kit/in-time';
import { ProductionHome } from '../../src/dashboards/production.dashboard';
import { WorkOrderOperationViews } from '../../src/views/work-order-operation.view';
import { WorkOrderViews } from '../../src/views/work-order.view';
import type { Role } from '../fixtures/stock-company';
import { loadVolume, loadWorkOrders } from '../fixtures/volume';
import { issueRoom } from '../making/issues/issues';
import { BILL_OF_DESK, runWorkshop } from '../making/workshop';
import { askOverMcp } from '../reverse/reversing';

type Row = Record<string, any>;
let room: Awaited<ReturnType<typeof runWorkshop>>;
beforeAll(async () => {
  room = await runWorkshop();
});
afterAll(() => room?.close());

describe('What an AI agent may do in production', () => {
  const ask = (by: Role, name: string, args: object = {}) => askOverMcp(room.app.origin, room.users[by], name, args);

  /** The buttons an agent is offered, and by whose agent they are found: *Screens* and *Who may do what* of docs/stages/04/design.md. */
  const OFFERED: Record<string, Role[]> = {
    erp_release_work_order: ['production'],
    erp_finish_work_order: ['production'],
    erp_issue_materials: ['production', 'clerk', 'manager', 'fetchesMaterials'],
    erp_post_material_issue: ['clerk', 'manager', 'fetchesMaterials'],
    erp_report_operation: ['production', 'shopFloor'],
    erp_post_production_report: ['production', 'shopFloor'],
    erp_where_did_it_go: ['production', 'clerk', 'manager'],
    erp_what_is_in_it: ['production', 'clerk', 'manager'],
  };
  /** The other buttons of production. */
  const KEPT = [
    'erp_activate_bill', 'erp_new_bill_version', 'erp_load_bill', 'erp_reopen_work_order', 'erp_cancel_work_order', 'erp_copy_work_order', 'erp_change_work_order_dates', 'erp_check_materials', 'erp_short_materials',
    'erp_return_materials', 'erp_reverse_material_issue', 'erp_start_operation', 'erp_stop_work', 'erp_reverse_production_report',
  ];

  it('finds the buttons its person may press, and no others', async () => {
    for (const by of ['employee', 'production', 'shopFloor', 'fetchesMaterials', 'clerk', 'manager', 'sales', 'purchasing'] as const) {
      const offered = await ask(by, 'list_actions');
      const found = [...Object.keys(OFFERED), ...KEPT].filter((action) => offered.includes(`${action}\\"`));
      expect([by, found]).toEqual([by, Object.keys(OFFERED).filter((action) => OFFERED[action].includes(by))]);
    }
  });

  it('presses none of them in the place of a person', async () => {
    const { draftIssue } = issueRoom(room);
    const { id: bill } = await room.draftBill(BILL_OF_DESK);
    expect(await room.press('erp_bill_of_materials', 'erp_activate_bill', bill, 'production')).toMatchObject({ ok: true });
    await room.receive('MAIN', [{ item: 'TOP', quantity: 100 }, { item: 'LEG', quantity: 100 }, { item: 'SCREW', quantity: 1000 }]);
    const [draft, live] = [await room.draftWorkOrder({ product: 'DESK', quantity: 10 }), await room.draftWorkOrder({ product: 'DESK', quantity: 10 })];
    expect(await room.press('erp_work_order', 'erp_release_work_order', live.id, 'production')).toMatchObject({ ok: true });
    const [{ id: operation }] = await room.rows('erp_work_order_operation', { work_order: live.id, operation_number: 10 });
    const issue = await draftIssue(live.id, { lines: [{ item: 'LEG', quantity: 1 }] });
    const report = (await room.create('shopFloor', 'erp_production_report', { work_order: live.id, operation, good_quantity: 1 })).id;
    const before = await room.rows('erp_stock_ledger', {});
    for (const [by, objectName, actionName, recordId, params] of [
      ['production', 'erp_work_order', 'erp_release_work_order', draft.id],
      ['production', 'erp_work_order', 'erp_finish_work_order', live.id, { finish_anyway: true }],
      ['clerk', 'erp_work_order', 'erp_issue_materials', live.id],
      ['clerk', 'erp_material_issue', 'erp_post_material_issue', issue],
      ['shopFloor', 'erp_work_order_operation', 'erp_report_operation', operation, { good_quantity: 1 }],
      ['shopFloor', 'erp_production_report', 'erp_post_production_report', report],
    ] as const) expect([actionName, await ask(by, 'run_action', { objectName, actionName, recordId, params })]).toEqual([actionName, expect.stringContaining('ACTION_CONFIRMATION_REQUIRED')]);
    const status = async (object: string, id: string) => (await room.rows(object, { id }))[0].status;
    expect([await status('erp_work_order', draft.id), await status('erp_work_order', live.id), await status('erp_material_issue', issue), await status('erp_production_report', report)]).toEqual(['draft', 'released', 'draft', 'draft']);
    expect([(await room.rows('erp_material_issue', {})).length, (await room.rows('erp_production_report', {})).length]).toEqual([1, 1]);
    expect(await room.rows('erp_stock_ledger', {})).toEqual(before);
  });

  it('reads the work of its person, without an hourly rate that its person may not see', async () => {
    const [{ id }] = await room.app.database.query<{ id: string }>(`insert into erp_work_center (id, organization_id, created_by, updated_by, code, name, hourly_rate, active)
      select 'saw', organization_id, created_by, updated_by, 'SAW', 'The saw', 73.25, true from erp_warehouse limit 1 returning id`);
    const query = (by: Role) => ask(by, 'query_records', { objectName: 'erp_work_center', where: { id } });
    expect(await query('purchasing')).toContain('73.25');
    const seen = await query('shopFloor');
    expect(seen).toContain('The saw');
    expect(seen).not.toContain('73.25');
  });
});

// docs/stages/04/design.md: *To Do* within 2 seconds with 10,000 work orders, of which 500 are released with five materials each.
describe('The screens of production with 10,000 work orders', () => {
  const LIMIT = 2_000;
  beforeAll(async () => {
    await loadVolume(room.app);
    await loadWorkOrders(room.app);
  });
  /** Answers what a person gets, and holds the time it took to the limit. */
  const inTime = async (by: Role, method: 'GET' | 'POST', path: string, body?: unknown) => {
    const start = performance.now();
    const answer = await room.call(by, method, path, body);
    const took = performance.now() - start;
    expect(answer).toMatchObject({ ok: true });
    if (process.env.SHOW) console.log(`${path.slice(0, 60)}: ${Math.round(took)} ms`);
    expect(took).toBeLessThan(onThisMachine(LIMIT));
    return answer.data;
  };
  /** Opens a list as the console does: its columns, its filter and its order, the names of what the rows point at, and how many there are. */
  const opened = (by: Role, object: string, { columns, filter, sort }: Row, narrowed: unknown[] = []) => {
    const fields = columns.map(({ field }: Row) => field);
    const parameters = new URLSearchParams({
      top: '50', select: ['id', ...fields].join(), populate: fields.filter((field: string) => /^(work_order|product|work_center)$/.test(field)).join(),
      sort: sort.map(({ field }: Row) => field).join(), filter: JSON.stringify([...(filter ?? []).map(({ field, operator, value }: Row) => [field, operator, value]), ...narrowed]),
    });
    return inTime(by, 'GET', `/data/${object}?${parameters}`);
  };

  it('To Do shows what can be done, the first due first, also of one work center', async () => {
    const toDo = (WorkOrderOperationViews.listViews as Row).to_do;
    const { records, total } = await opened('shopFloor', 'erp_work_order_operation', toDo);
    // The order that a test above has released can be begun too.
    const others = (await room.rows('erp_work_order_operation', {})).filter(({ id, ready_quantity }) => !id.startsWith('volume') && Number(ready_quantity) > 0).length;
    expect([records.length, total]).toEqual([50, 500 + others]);
    expect(records.map((row: Row) => row.due_on)).toEqual(records.map((row: Row) => row.due_on).sort());
    expect(records[0]).toMatchObject({ product: { name: expect.stringContaining('Volume item') }, work_center: { name: expect.stringContaining('Volume center') } });
    const one = await opened('shopFloor', 'erp_work_order_operation', toDo, [['work_center', '=', 'volume-wc-3']]);
    expect(one.total).toBe(50);
  });

  it.each(['erp_work_order'] as const)('every list of %s', async (object) => {
    for (const view of Object.values(WorkOrderViews.listViews as Row)) await opened('production', object, view);
  });

  it('Short Materials adds up 500 orders, when none of their 2,500 materials is there', async () => {
    const short = async () => (await inTime('purchasing', 'POST', '/actions/erp_work_order/erp_short_materials', { params: {} })).materials;
    const before = (await short()).length;
    await room.app.database.query(`update erp_stock_balance set on_hand = 0 where warehouse = 'volume-w1' and item in (select item from erp_work_order_material where still_needed_quantity > 0)`);
    expect((await short()).length).toBe(before + 2_500);
  });

  it('the overview counts', async () => {
    const queries = ProductionHome.widgets.map(({ dataset, values, dimensions = [], filter }: Row) => ({ datasetName: dataset, selection: { dimensions, measures: values, runtimeFilter: filter } }));
    const { results } = await inTime('production', 'POST', '/analytics/dataset/query/batch', { queries });
    expect(results).toHaveLength(ProductionHome.widgets.length);
  });
});
