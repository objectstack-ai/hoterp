import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import config from '../fixtures/config';
import { PERMISSION_SETS, type Role } from '../fixtures/stock-company';
import { OUTSIDE_BUTTONS } from '../outside/who-may-press';
import { QUALITY_BUTTONS } from '../quality/who-may-press';
import { MAKING_BUTTONS, PRESSED, PRINTED } from './who-may-press';
import { openWorkshop } from './workshop';

const actions = new Map(config.actions!.map((action) => [action.name, action]));
const bodyOf = (name: string) => (actions.get(name)?.body as { source: string } | undefined)?.source ?? '';
/** Written, but for a report whose pieces are inspected: test/quality/workshop/inspected.test.ts. */
const PARTLY = 'erp_reverse_production_report';
/** Buttons that a later card writes. What they do is tested there; here, that they say so. */
const EMPTY = Object.keys(PRESSED).filter((name) => bodyOf(name).includes('NOT_BUILT_YET') && name !== PARTLY);

describe('The buttons of production', () => {
  let room: Awaited<ReturnType<typeof openWorkshop>>;
  let records: Record<string, Record<string, string>>;
  beforeAll(async () => {
    room = await openWorkshop();
    const seed = async (object: string, values: Record<string, unknown>) => (await room.stack.seed(object, [values]))[0].id as string;
    const [DESK, LEG, GLUE, MAIN] = ['DESK', 'LEG', 'GLUE', 'MAIN'].map(room.idOf);
    records = { erp_work_order: {}, erp_work_order_operation: {}, erp_material_issue: {}, erp_production_report: {} };
    records.erp_bill_of_materials = {
      draft: await seed('erp_bill_of_materials', { item: DESK, version: 1 }), active: await seed('erp_bill_of_materials', { item: DESK, version: 2, status: 'active' }),
    };
    records.erp_batch = { draft: await seed('erp_batch', { item: GLUE, batch_number: 'L1' }) };
    for (const status of ['draft', 'released']) {
      const work_order = await seed('erp_work_order', { product: DESK, quantity: 10, status });
      records.erp_work_order[status] = work_order;
      records.erp_work_order_operation[status] = await seed('erp_work_order_operation', { work_order, operation_number: 10, name: 'Assemble', reported: true });
    }
    const [work_order, operation] = [records.erp_work_order.released, records.erp_work_order_operation.released];
    const material = await seed('erp_work_order_material', { work_order, item: LEG, base_quantity: 4 });
    records.erp_work_order_material = { released: material };
    for (const status of ['draft', 'posted']) {
      records.erp_material_issue[status] = await seed('erp_material_issue', { work_order, warehouse: MAIN, status });
      await seed('erp_material_issue_line', { material_issue: records.erp_material_issue[status], material, item: LEG, quantity: 1 });
      records.erp_production_report[status] = await seed('erp_production_report', { work_order, operation, good_quantity: 1, status });
    }
  });
  afterAll(() => room?.close());

  const press = async (name: string, by: Role) => {
    const { on, status } = PRESSED[name];
    const id = records[on][status];
    const answer = await room.press(on, name, id, by);
    // A button of the row's own menu that is for ticked rows as well.
    if (ticked.has(name)) {
      const { ok, status, code, message } = await room.pressTicked(on, name, [id], by);
      expect({ ok, status, code, message }, `${by} ticks one`).toMatchObject({ ok: answer.ok, status: answer.status, code: answer.code, message: answer.message });
    }
    return answer;
  };
  const views = config.views!.flatMap((view) => [view.list, ...Object.values(view.listViews ?? {})]) as { bulkActionDefs?: { name: string; operation: string }[] }[];
  const ticked = new Set(views.flatMap((view) => view?.bulkActionDefs ?? []).filter(({ operation, name }) => operation === 'custom' && name in PRESSED).map(({ name }) => name));

  it('are all named here, and those of outside work in test/outside', () => {
    const objects = new Set(['erp_bill_of_materials', 'erp_work_order', 'erp_work_order_material', 'erp_work_order_operation', 'erp_material_issue', 'erp_production_report', 'erp_batch', 'erp_work_center']);
    const theirs = [...actions.values()]
      .filter(({ name, objectName }) => objects.has(objectName!) && ![...OUTSIDE_BUTTONS, ...QUALITY_BUTTONS].includes(name))
      .map(({ name }) => name);
    expect(theirs.sort()).toEqual([...MAKING_BUTTONS].sort());
    for (const name of MAKING_BUTTONS) expect([name, actions.get(name)!.type]).toEqual([name, PRINTED.includes(name) ? 'url' : 'script']);
  });

  it('a button for ticked rows is in the menu of the row too, because one ticked row offers only that', () => {
    for (const name of ticked) expect(actions.get(name)!.locations, name).toContain('record_row');
  });

  it('an agent is offered to make what an order lacks, after a person has said yes, and not to make what runs low', () => {
    for (const name of ['erp_make_missing', 'erp_make_missing_materials']) expect(actions.get(name)!.ai, name).toMatchObject({ exposed: true, requiresConfirmation: true });
    expect(actions.get('erp_make_low_stock')!.ai?.exposed ?? false).toBe(false);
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
});
