import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import config from '../../objectstack.config';
import * as planViews from '../../src/views/plan.view';
import { SuggestionViews } from '../../src/views/suggestion.view';
import { WorkOrderMaterialViews } from '../../src/views/work-order-material.view';
import { WorkOrderOperationViews } from '../../src/views/work-order-operation.view';
import { day } from '../fixtures/stock-company';
import { openShop, type Shop } from '../outside/shop';

// The plan of Maple Lane Furniture as a new installation shows it: docs/stages/05/design.md, *Demo data*. What stands here was worked out by hand from the orders and the stock before the run had
// worked it out, and test/outside/demo-saved.test.ts saves what the run writes.
type Row = Record<string, any>;
const PLANNER = 'hanna.brandt@example.com';
const WORKER = 'tom.alder@example.com';
const MEANS: Record<string, (value: unknown) => unknown> = { equals: (value) => value, greater_than: (value) => ({ $gt: value }), is_null: () => null, is_not_null: () => ({ $ne: null }) };

describe('The plan of the demo company', () => {
  let shop: Shop;
  beforeAll(async () => {
    vi.stubEnv('OS_AUTOMATION_SCHEDULED_WORK_ENABLED', 'true'); // the plan is worked by a job
    vi.stubEnv('OS_LOCALIZATION_CURRENCY', 'USD');
    const staff = { object: 'sys_user', externalId: 'email', records: config.demoStaff!.map(({ name, email }) => ({ name, email })) };
    shop = await openShop({ ...config, data: [staff, ...config.data!] } as typeof config);
    for (const object of ['erp_item', 'erp_warehouse']) for (const { id, code } of await shop.rows(object)) shop.know(code, id);
    // The warehouses of the worked examples, which every test has, are none of Maple Lane.
    for (const code of ['MAIN', 'SHOP']) await shop.good(shop.call('masterData', 'PATCH', `/data/erp_warehouse/${shop.idOf(code)}`, { active: false }));
  });
  afterAll(async () => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    await shop?.close();
  });

  const dayOf = (value: unknown) => (value == null ? null : String(value instanceof Date ? value.toISOString() : value).slice(0, 10));
  const number = (value: unknown) => (value == null ? null : Number(value));
  const planned = async () => ({
    suggestions: (await shop.rows('erp_suggestion', { status: 'open' }))
      .map((row) => [row.kind, row.item_code, number(row.quantity), dayOf(row.needed_on), dayOf(row.start_on), dayOf(row.ready_on), number(row.late_by) || 0].join(' ')).sort(),
    messages: (await shop.rows('erp_plan_message')).map((row) => [row.kind, row.document, row.item_code, dayOf(row.wanted_on) ?? '', number(row.wanted_quantity) ?? ''].join(' ').trim()).sort(),
    late: (await shop.rows('erp_plan_late_line')).map((row) => [row.document, row.item_code, row.waits_for ?? dayOf(row.possible_on)].join(' ')).sort(),
    notPlanned: (await shop.rows('erp_plan_item')).filter(({ problem }) => problem).map((row) => `${row.item_code}: ${row.problem}`),
  });
  const run = async () => {
    await shop.stack.kernel.getService<any>('objectql').insert('erp_planning_run', { slot: 'waiting', status: 'waiting', asked_by: null, asked_at: new Date().toISOString() }, { context: { isSystem: true } });
    await shop.stack.kernel.getService<any>('job').trigger('erp_work_planning_run');
    expect((await shop.rows('erp_planning_run', { status: 'done' })).length).toBeGreaterThan(1);
  };
  const suggestions = [
    // Eight big desks for T+6: one is in stock and four are being made. A desk takes 5 days, and nothing starts before tomorrow.
    `make DSK-180 3 ${day(6)} ${day(1)} ${day(8)} 2`,
    // Thirty for T+40.
    `make DSK-180 30 ${day(40)} ${day(35)} ${day(40)} 0`,
    // Each has one top, which takes 2 days: 3 more for the four that are being made on T+4, and the thirty.
    `make TOP-180 3 ${day(4)} ${day(2)} ${day(4)} 0`,
    `make TOP-180 30 ${day(35)} ${day(33)} ${day(35)} 0`,
    // 30 tops of a sheet each and 30 to stay in stock: 40, as the mill sells no fewer.
    `order BRD-OAK-18 40 ${day(33)} ${day(23)} ${day(33)} 0`,
    // Four legs a desk.
    `order LEG-710 120 ${day(35)} ${day(28)} ${day(35)} 0`,
  ].sort();
  /** The number of a document as `planned` writes it, with the number of its line. */
  const messages = [
    `needed_earlier WO-000012 DSK-180 ${day(6)}`,
    `needed_earlier WO-000010 TOP-180 ${day(1)}`,
    `needed_earlier PO-000020 · 1 LEG-710 ${day(-23)}`,
    `still_a_draft PO-000019 · 1 LEG-710 ${day(-3)}`,
    // 37 big desks are to be made, each with a pair of runners. 13 pairs are there, enough until the thirty desks, and 20 are to come: 4 of the next 30 will do, and both orders come too early.
    `less_needed PO-000013 · 2 RUN-450  4`,
    `too_early PO-000009 · 1 RUN-450 ${day(35)}`,
    `too_early PO-000013 · 2 RUN-450 ${day(35)}`,
    // 107 handles are there.
    'not_needed PO-000013 · 1 HDL-128',
    'not_needed RQ-000001 · 1 HDL-128',
  ].sort();

  it('suggests on three levels, with one that will be late, and has a message of each kind', async () => {
    const found = await planned();
    expect(found.suggestions).toEqual(suggestions);
    expect(found.messages).toEqual(messages);
    expect(new Set(found.messages.map((words) => words.split(' ')[0])).size).toBe(5);
    expect(found.late).toEqual([`SO-000011 · 3 DSK-160 DSK-160`, `SO-000019 · 1 HDL-128 ${day()}`, `SO-000027 · 1 DSK-180 ${day(11)}`]);
    expect(found.notPlanned).toEqual(['DSK-160: We make it, and it has no active bill of materials.']);
  });

  it('has a row on every page of Planning and of Outside Work', async () => {
    const lists = [...Object.values(planViews), SuggestionViews].flatMap((view: any) => [view.list, ...Object.values(view.listViews ?? {})]) as Row[];
    const outside = Object.entries(WorkOrderOperationViews.listViews!).filter(([name]) => name.startsWith('outside_')).map(([, list]) => list as Row);
    expect(outside).toHaveLength(4);
    for (const { data, filter = [], label } of [...lists, ...outside]) {
      const where = Object.fromEntries(filter.map(({ field, operator, value }: Row) => [field, MEANS[operator]!(value)]));
      expect((await shop.rows(data.object, where)).length, `${data.object} ${label}`).toBeGreaterThan(0);
    }
  });

  it('shows the planner what to make and what is short, and the worker what to do, and neither sees more', async () => {
    const as = async (email: string) => {
      const token = await shop.stack.signIn(email);
      return async (object: string) => {
        const answer = await shop.stack.apiAs(token, 'GET', `/data/${object}?limit=200`);
        const body: any = await answer.json();
        return answer.ok ? ((body.data ?? body).records as Row[]) : answer.status;
      };
    };
    const ids = (rows: Row[] | number) => (Array.isArray(rows) ? rows.map(({ id }) => id) : rows);
    const rowsOf = async ({ data, filter = [] }: Row) => ids(await shop.rows(data.object, Object.fromEntries(filter.map(({ field, operator, value }: Row) => [field, MEANS[operator]!(value)]))));
    const [planner, worker] = [await as(PLANNER), await as(WORKER)];
    expect(await planner('erp_suggestion')).toHaveLength(suggestions.length);
    expect((await planner('erp_work_order') as Row[]).filter(({ status }) => status === 'draft').length).toBeGreaterThan(0);
    const short = Object.values(WorkOrderMaterialViews.listViews ?? {})[0] as Row;
    expect(ids(await planner('erp_work_order_material'))).toEqual(expect.arrayContaining(await rowsOf(short) as string[]));
    const toDo = await rowsOf(WorkOrderOperationViews.listViews!.to_do as Row);
    expect(toDo).not.toEqual([]);
    expect(ids(await worker('erp_work_order_operation'))).toEqual(expect.arrayContaining(toDo as string[]));
    expect(await worker('erp_suggestion')).toBe(403);
    for (const ask of [planner, worker]) expect(await ask('erp_sales_bill')).toBe(403);
  });

  it('stays as it is when the plan is worked again, today and in the night after', async () => {
    const before = await planned();
    await run();
    expect(await planned()).toEqual(before);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse(`${day(1)}T02:00:00Z`) });
    await run();
    const { late, ...after } = await planned();
    vi.useRealTimers();
    const { late: lateBefore, ...others } = before;
    expect(after).toEqual(others);
    // The handles of an order that is a week late can go today, and tomorrow they can go tomorrow.
    expect(late).toEqual(lateBefore.map((line) => (line.startsWith('SO-000019') ? line.replace(day(), day(1)) : line)));
  });

  it('lets the worker report the frames that are back from the coater', async () => {
    const [{ id: order }] = await shop.rows('erp_work_order', { order_number: 'WO-000016' });
    await shop.did(order, 30, 7, 0);
    expect((await shop.rows('erp_work_order', { id: order }))[0]).toMatchObject({ made_quantity: 7 });
    await shop.workAddsUp();
  });

  it('lets the planner have the late desks and their tops made', async () => {
    const wanted = (await shop.rows('erp_suggestion', { status: 'open', kind: 'make' })).filter(({ quantity }) => Number(quantity) === 3);
    expect(await shop.pressTicked('erp_suggestion', 'erp_make_suggestions', wanted.map(({ id }) => id), 'production')).toMatchObject({ ok: true });
    const made = (await shop.rows('erp_suggestion')).filter(({ status }) => status === 'accepted');
    expect(made.map(({ item_code }) => item_code).sort()).toEqual(['DSK-180', 'TOP-180']);
    for (const { work_order } of made) expect(await shop.rows('erp_work_order', { id: work_order })).toMatchObject([{ status: 'draft', quantity: 3 }]);
  });
});
