import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { orderroom } from '../orders/orderroom';
import { ONE_PIECE_EACH } from './one-piece-each';
import { openPlanner, type Planner } from './planner';

const MINUTE = 60_000;
/** One piece of every item, with something before it. */
const after = (what: string) => ONE_PIECE_EACH.replace('await pause?.();', `await pause?.();\n${what}`);
const TAKEN_OVER = `await ctx.api.object('erp_planning_run').update({ attempt: 7 }, { multi: true, where: { slot: 'running' } });`;
/** And a message about every line of a purchase order, that it is still a draft. */
const ABOUT_ORDERS = `${ONE_PIECE_EACH.replace('const calculate =', 'const onePieceEach =')}
const calculate = async (input, pause) => {
  const orders = new Map((await ctx.api.object('erp_purchase_order').find({})).map((order) => [order.id, order]));
  input.purchase_order_lines = (await ctx.api.object('erp_purchase_order_line').find({})).map((line) => ({ ...line, order_number: orders.get(line.purchase_order).order_number }));
  const messages = input.purchase_order_lines.map(({ id, item, warehouse }) => ({
    kind: 'still_a_draft', about: 'purchase_order_line', id, item, place: warehouse, quantity: 100000, day: input.today, wanted_on: null, wanted_quantity: null, rests_on: { day: null, wanted_on: null },
  }));
  return { ...(await onePieceEach(input, pause)), messages };
};
`;
const CALCULATIONS = {
  failing: after(`throw new Error('No memory left');`),
  // As if *Order* were pressed while the run calculates: src/planning/run/protocol.ts says what accepting does to this row. PIN is no longer planned then, which only another reading finds.
  accepted_once: after(`
    const [{ accepted_count }] = await ctx.api.object('erp_plan').find({});
    if (accepted_count === 0) {
      await ctx.api.object('erp_plan').update({ accepted_count: 1 }, { multi: true, where: { key: 'plan' } });
      await ctx.api.object('erp_item').update({ planned_by: 'level' }, { multi: true, where: { code: 'PIN' } });
    }
  `),
  always_accepted: after(`
    const [{ accepted_count, writing_run }] = await ctx.api.object('erp_plan').find({});
    if (!writing_run) await ctx.api.object('erp_plan').update({ accepted_count: accepted_count + 1 }, { multi: true, where: { key: 'plan' } });
  `),
  too_large: after(`return { refused: ['too_many_suggestions', { most: '50000' }] };`),
  // As if ten minutes had passed and another server had taken the run.
  taken_over: after(TAKEN_OVER),
  // The same when it has already put itself on the plan: the last thing before it writes.
  taken_over_late: { calculate: ONE_PIECE_EACH, before_writing: TAKEN_OVER },
  about_orders: ABOUT_ORDERS,
};

/** Rule 262 of docs/stages/05/design.md. What two servers and twenty people do at once: test/postgres/planning.test.ts. */
describe('A planning run', () => {
  let room: Planner;
  beforeAll(async () => {
    room = await openPlanner(CALCULATIONS);
    await room.newItem('NUT');
    await room.newItem('PIN');
  });
  beforeEach(async () => {
    await room.empty();
    await room.engine.update('erp_item', { planned_by: 'need' }, { where: { code: { $in: ['NUT', 'PIN'] } }, multi: true, context: { isSystem: true } });
  });
  afterAll(() => room?.close());

  it('is asked for, and worked by the job', async () => {
    const answer = await room.calculate('production');
    expect(answer).toMatchObject({ ok: true, data: { run: expect.stringMatching(/^PLAN-\d{6}$/) } });
    expect(await room.lastRun()).toMatchObject({ status: 'waiting', slot: 'waiting' });
    expect(await room.suggestions()).toEqual({});
    await room.work();
    const run = await room.lastRun();
    expect(run).toMatchObject({ status: 'done', slot: null, tries: 1, items: 2, suggestions: 2, messages: 0, not_planned: 0, why_it_failed: null });
    expect(await room.suggestions()).toEqual({ NUT: 'order 1 MAIN', PIN: 'order 1 MAIN' });
    expect((await room.rows('erp_suggestion')).map(({ what_for }) => what_for)).toEqual(['Minimum: 1', 'Minimum: 1']);
    const plan = await room.thePlan();
    expect(plan).toMatchObject({ calculated_by: run.id, writing_run: null, writing_attempt: null, places: expect.stringContaining('MAIN: MAIN, SHOP') });
    expect(new Date(plan.calculated_at) >= new Date(run.started_at) && new Date(plan.calculated_at) <= new Date(run.ended_at)).toBe(true);
    // Nothing waits any more.
    await room.work();
    expect(await room.runs()).toHaveLength(1);
  });

  it('names the preferred supplier of what is ordered, and brings it up to date', async () => {
    await room.plan();
    const [{ id, name }] = await room.rows('erp_supplier', { code: 'MILL' });
    await room.write('erp_item', room.idOf('NUT'), { preferred_supplier: id });
    await room.plan();
    expect((await room.rows('erp_suggestion')).map(({ item_code, supplier, supplier_name }) => [item_code, supplier ?? null, supplier_name ?? null]).sort()).toEqual([['NUT', id, name], ['PIN', null, null]]);
    await room.write('erp_item', room.idOf('NUT'), { preferred_supplier: null });
  });

  it('is there once: whoever asks while one waits is told, and one more can be asked for while one runs', async () => {
    expect(await room.calculate()).toMatchObject({ ok: true });
    expect(await room.calculate('production')).toMatchObject({ code: 'PLAN_WAITS_ALREADY' });
    expect(await room.call('purchasing', 'POST', '/actions/erp_planning_run/erp_calculate_plan_again', { params: {} })).toMatchObject({ code: 'PLAN_WAITS_ALREADY' });
    await room.write('erp_planning_run', (await room.lastRun()).id, { slot: 'running', status: 'running', attempt: 1, tries: 1, sign_of_life: new Date().toISOString(), started_at: new Date().toISOString() });
    expect(await room.calculate()).toMatchObject({ ok: true });
    // The one that runs is another server's, so this one does nothing.
    await room.work();
    expect((await room.runs()).map(({ status }) => status)).toEqual(['running', 'waiting']);
  });

  it('EX-05-21 leaves every row as it was when nothing is new', async () => {
    await room.newItem(`OFF-${Date.now()}`, { active: false });
    await room.plan();
    const all = async () => [...(await room.rows('erp_suggestion')), ...(await room.rows('erp_plan_item'))].map(({ id, updated_at }) => [id, updated_at]).sort();
    const before = await all();
    expect(before).toHaveLength(5);
    await room.plan();
    expect(await all()).toEqual(before);
    expect((await room.rows('erp_plan_item')).map(({ problem }) => problem).filter(Boolean)).toEqual(['It is inactive.']);
  });

  it('takes what is no longer planned out of the plan', async () => {
    await room.plan();
    await room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf('NUT')}`, { planned_by: 'level' });
    await room.plan();
    expect(await room.suggestions()).toEqual({ PIN: 'order 1 MAIN' });
    await room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf('PIN')}`, { planned_by: 'level' });
    await room.plan();
    expect([await room.suggestions(), await room.rows('erp_plan_item')]).toEqual([{}, []]);
  });

  it('EX-05-22 that stops is started again after ten minutes, and until then the old plan is there', async () => {
    await room.plan();
    const old = await room.thePlan();
    await room.newItem('NEW-ONE');
    await room.calculate();
    // The server stopped while it wrote: the run runs, and keeps the plan.
    const { id } = await room.lastRun();
    const silentFor = (minutes: number) => ({ sign_of_life: new Date(Date.now() - minutes * MINUTE).toISOString() });
    await room.write('erp_planning_run', id, { slot: 'running', status: 'running', attempt: 1, tries: 1, started_at: new Date().toISOString(), ...silentFor(9) });
    await room.write('erp_plan', old.id, { writing_run: id, writing_attempt: 1 });
    await room.work();
    expect(await room.lastRun()).toMatchObject({ status: 'running', attempt: 1 });
    expect(await room.suggestions()).toEqual({ NUT: 'order 1 MAIN', PIN: 'order 1 MAIN' });
    expect((await room.thePlan()).calculated_at).toEqual(old.calculated_at);

    await room.write('erp_planning_run', id, silentFor(11));
    await room.work();
    expect(await room.lastRun()).toMatchObject({ status: 'done', attempt: 2, tries: 2 });
    expect(await room.suggestions()).toEqual({ 'NEW-ONE': 'order 1 MAIN', NUT: 'order 1 MAIN', PIN: 'order 1 MAIN' });
    expect(await room.thePlan()).toMatchObject({ calculated_by: id, writing_run: null });
  });

  it('EX-05-78 that has stopped three times has failed, and the old plan stands', async () => {
    await room.plan();
    const old = await room.thePlan();
    await room.calculate();
    const { id } = await room.lastRun();
    await room.write('erp_planning_run', id, { slot: 'running', status: 'running', attempt: 3, tries: 3, started_at: new Date().toISOString(), sign_of_life: new Date(Date.now() - 11 * MINUTE).toISOString() });
    await room.write('erp_plan', old.id, { writing_run: id, writing_attempt: 3 });
    await room.work();
    expect(await room.lastRun()).toMatchObject({ status: 'failed', slot: null, why_it_failed: 'It was tried three times. The last time it gave no sign of life for ten minutes: the server stopped, or was too busy.' });
    expect(await room.thePlan()).toMatchObject({ calculated_at: old.calculated_at, writing_run: null, writing_attempt: null });
    expect(await room.suggestions()).toEqual({ NUT: 'order 1 MAIN', PIN: 'order 1 MAIN' });
    await room.plan(); // the next one can run
  });

  it('that ends with an error is tried again at once, and has failed after the third time', async () => {
    await room.plan();
    await room.calculate();
    const tries: unknown[] = [];
    for (let i = 0; i < 4; i++) {
      await room.work('failing');
      const { status, tries: count } = await room.lastRun();
      tries.push([status, count]);
    }
    expect(tries).toEqual([['running', 1], ['running', 2], ['failed', 3], ['failed', 3]]);
    expect((await room.lastRun()).why_it_failed).toBe('It was tried three times. The last time it ended with an error: No memory left');
    expect(await room.suggestions()).toEqual({ NUT: 'order 1 MAIN', PIN: 'order 1 MAIN' });
  });

  it('that finds the plan too large has failed at once, and the old plan stands', async () => {
    await room.plan();
    await room.calculate();
    await room.work('too_large');
    expect(await room.lastRun()).toMatchObject({
      status: 'failed', tries: 1,
      why_it_failed: 'The plan would have more than 50000 suggestions. Fill in Needs of How Many Days Together on items that are needed often, so that one suggestion covers many needs. Then plan cheap things that are used all the time by level.',
    });
    expect(await room.suggestions()).toEqual({ NUT: 'order 1 MAIN', PIN: 'order 1 MAIN' });
  });

  it('EX-05-74 reads again when something was accepted since it began to read', async () => {
    await room.calculate();
    await room.work('accepted_once');
    expect(await room.lastRun()).toMatchObject({ status: 'done', tries: 1 });
    expect(await room.thePlan()).toMatchObject({ accepted_count: 1, writing_run: null });
    expect(await room.suggestions()).toEqual({ NUT: 'order 1 MAIN' });
  });

  it('keeps the plan to itself the third time, and so comes to an end', async () => {
    await room.calculate();
    await room.work('always_accepted');
    expect(await room.lastRun()).toMatchObject({ status: 'done', tries: 1 });
    expect(await room.thePlan()).toMatchObject({ accepted_count: 2, writing_run: null });
  });

  it('that somebody else has taken over writes nothing any more', async () => {
    await room.calculate();
    await room.work('taken_over');
    expect(await room.lastRun()).toMatchObject({ status: 'running', attempt: 7 });
    expect(await room.suggestions()).toEqual({});
    expect(await room.thePlan()).toMatchObject({ calculated_at: null, writing_run: null });
  });

  it('that somebody else has taken over just before it writes writes nothing either', async () => {
    await room.plan();
    await room.newItem('LATE-ONE');
    await room.calculate();
    await room.work('taken_over_late');
    expect(await room.lastRun()).toMatchObject({ status: 'running', attempt: 7 });
    expect(await room.suggestions()).toEqual({ NUT: 'order 1 MAIN', PIN: 'order 1 MAIN' });
  });

  it('shows a message that was seen again when the line gets another item or warehouse', async () => {
    const order = await orderroom(room).draftOrder('purchase', { with: 'MILL', lines: [{ item: 'NUT', quantity: 1 }] });
    const change = (values: Record<string, unknown>) => room.call('purchasing', 'PATCH', `/data/erp_purchase_order_line/${order.lines[0]}`, values);
    const again = async () => {
      await room.calculate();
      await room.work('about_orders');
      const [{ id, item, warehouse, seen_at, seen_by }] = await room.rows('erp_plan_message');
      return { id, about: `${room.codeOf(item)} ${room.codeOf(warehouse)}`, seen: Boolean(seen_at || seen_by) };
    };
    const { id } = await again();
    const see = async () => expect(await room.pressTicked('erp_plan_message', 'erp_see_plan_messages', [id], 'purchasing')).toMatchObject({ ok: true });
    await see();
    expect(await again()).toEqual({ id, about: 'NUT MAIN', seen: true });
    expect(await change({ item: room.idOf('PIN') })).toMatchObject({ ok: true });
    expect(await again()).toEqual({ id, about: 'PIN MAIN', seen: false });
    await see();
    expect(await change({ warehouse: room.idOf('SHOP') })).toMatchObject({ ok: true });
    expect(await again()).toEqual({ id, about: 'PIN SHOP', seen: false });
  });

  it('tells whoever presses Seen while a run writes to try again', async () => {
    await orderroom(room).draftOrder('purchase', { with: 'MILL', lines: [{ item: 'NUT', quantity: 1 }] });
    await room.calculate();
    await room.work('about_orders');
    const [{ id }] = await room.rows('erp_plan_message');
    const see = () => room.pressTicked('erp_plan_message', 'erp_see_plan_messages', [id], 'purchasing');
    const plan = (await room.rows('erp_plan'))[0].id;
    await room.write('erp_plan', plan, { writing_run: (await room.lastRun()).id, writing_attempt: 1 });
    expect(await see()).toMatchObject({ ok: false, code: 'PLAN_IS_BEING_WRITTEN' });
    await room.write('erp_plan', plan, { writing_run: null, writing_attempt: null });
    expect(await see()).toMatchObject({ ok: true });
  });

  it('says why nothing can be planned, and is not tried again', async () => {
    await room.settings({ main_warehouse: null });
    await room.calculate();
    await room.work();
    expect(await room.lastRun()).toMatchObject({ status: 'failed', tries: 1, why_it_failed: 'No main warehouse for planning is chosen. Choose one in HotERP Settings, then press Calculate.' });

    await room.newWarehouse('CLOSED');
    await room.settings({ main_warehouse: room.idOf('CLOSED') });
    await room.warehouse('CLOSED', { active: false });
    await room.calculate();
    await room.work();
    expect(await room.lastRun()).toMatchObject({ status: 'failed', why_it_failed: 'The main warehouse for planning, CLOSED, is inactive. Choose another one in HotERP Settings, then press Calculate.' });
  });

  describe('every night', () => {
    const look = () => room.stack.kernel.getService<any>('job').trigger('erp_ask_for_nightly_plan');
    /** The company of the tests is in UTC. */
    const at = (time: string) => vi.setSystemTime(new Date(`${time}Z`));
    beforeAll(() => {
      vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
    });
    afterAll(() => {
      vi.useRealTimers();
    });
    const asked = async () => (await room.runs()).length;

    it('is asked for once after two, by nobody', async () => {
      const today = new Date().toISOString().slice(0, 10);
      at(`${today}T01:50:00`);
      await look();
      expect(await asked()).toBe(0);
      at(`${today}T02:00:00`);
      await look();
      expect((await room.runs()).map(({ status, asked_by }) => [status, asked_by])).toEqual([['waiting', null]]);
      await room.work();
      at(`${today}T02:10:00`);
      await look();
      expect(await asked()).toBe(1);
    });

    it('is not asked for where nothing is planned by need', async () => {
      const today = new Date().toISOString().slice(0, 10);
      await room.engine.update('erp_item', { planned_by: 'level' }, { where: { planned_by: 'need' }, multi: true, context: { isSystem: true } });
      at(`${today}T03:00:00`);
      await look();
      expect(await asked()).toBe(0);
    });
  });
});
