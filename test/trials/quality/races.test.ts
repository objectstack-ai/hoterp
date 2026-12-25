import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Answer, User } from '../../kit/app';
import { allAtOnce, outcomes } from '../../kit/concurrency';
import { day } from '../../fixtures/stock-company';
import { workshop } from '../../making/workshop';
import { runProbes, type Probes } from './room';

const later = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));
const jitter = (most: number) => later(Math.random() * most);
const said = (answers: Answer[]) => answers.map(({ code, message }) => `${code} ${message}`).join();

// The races under *To try in the skeleton PR* of docs/stages/06-quality/design.md, with what is not written yet by the probes beside this file. What came out is in docs/stages/06-quality/trials.md.
// Accept by two with overlapping ticks and Finish beside Confirm of another order are tests of the real buttons by now: test/postgres/inspections.test.ts. So is a line that names a
// hold, posted while the hold is decided otherwise: test/postgres/held-goods.test.ts.
describe('goods that are inspected, held and blocked, with several people at once', () => {
  let room: Probes;
  let making: ReturnType<typeof workshop>;
  let inspectors: User[];
  let deciders: User[];
  let clerks: User[];
  let makers: User[];
  beforeAll(async () => {
    room = await runProbes();
    making = workshop(room);
    inspectors = await room.app.users(5, 'erp_inspector');
    deciders = await room.app.users(5, 'erp_quality_manager');
    clerks = await room.app.users(5, 'erp_stock_clerk');
    makers = await room.app.users(5, 'erp_shop_floor');
  });
  afterAll(() => room?.close());

  /** What waits and is held on the balance rows is what the open inspections and holds say, and nothing is below zero. */
  const agrees = async (item: string) => {
    const state = await room.stateOf(item);
    expect([state.waiting, state.held], item).toEqual([state.inspected, state.left]);
    for (const { on_hand, waiting, held } of state.balances) {
      expect(Math.min(Number(waiting), Number(held))).toBeGreaterThanOrEqual(0);
      expect(Number(on_hand)).toBeGreaterThanOrEqual(Number(waiting) + Number(held));
    }
    return state;
  };
  const rounds = async (count: number, play: (round: number) => Promise<string>) => {
    const seen: Record<string, number> = {};
    for (let round = 0; round < count; round++) {
      const what = await play(round);
      seen[what] = (seen[what] ?? 0) + 1;
    }
    console.log(`${expect.getState().currentTestName!.split(' > ').at(-1)}: ${JSON.stringify(seen)}`);
    await room.addsUp();
    await room.ordersAddUp();
    await making.workAddsUp();
  };
  /** A released order. An operation whose name begins with *Inspected* has a plan. */
  const order = async (product: string, quantity: number, operations: string[], others = {}) => {
    const { id } = await making.draftWorkOrder({ product, quantity, ...others });
    const steps: string[] = [];
    for (const [i, name] of operations.entries()) {
      const plan = name.startsWith('Inspected') ? { plan: room.idOf('LOOK') } : {};
      steps.push((await room.create('production', 'erp_work_order_operation', { work_order: id, operation_number: (i + 1) * 10, name, reported: true, ...plan })).id);
    }
    const released = await room.press('erp_work_order', 'erp_release_work_order', id, 'production');
    expect(released.ok, said([released])).toBe(true);
    return { id, steps };
  };
  const report = (step: string, good_quantity: number, by: User, others = {}) => room.press('erp_work_order_operation', 'erp_report_operation', step, by, { good_quantity, minutes: 5, ...others });

  it('Split beside the reversal of the receipt', () =>
    rounds(20, async () => {
      const item = await room.item();
      const { id, inspections: [inspection] } = await room.received([{ item, quantity: 100 }]);
      const [split, reversed] = await Promise.all([
        jitter(60).then(() => room.press('erp_inspection', 'erp_split_inspection', inspection.id, inspectors[0], { quantity: 20 })), jitter(60).then(() => room.press('erp_purchase_receipt', 'erp_reverse_receipt', id, 'manager')),
      ]);
      expect(reversed.ok, said([reversed])).toBe(true);
      if (!split.ok) expect(split.code).toBe('INSPECTION_CLOSED');
      const state = await agrees(item);
      expect([state.on_hand, state.waiting]).toEqual([0, 0]);
      expect(state.inspections.map(({ status }) => status)).toEqual(split.ok ? ['cancelled', 'cancelled'] : ['cancelled']);
      return split.ok ? 'split, then reversed' : 'reversed, and Split refused';
    }), 600_000);

  // Both write the batch first. The row of the batch in the stock is there already, so that each has both rows to take.
  it.each([['a report that dates the batch', 'Make'], ['a report that dates the batch, with pieces that wait', 'Inspected'], ['Finish that brings the pieces into the batch', 'Inspected']])('Block Batch beside %s', (what, name) =>
    rounds(20, async () => {
      const product = await room.item({ plan: null, batches: ['A'] });
      const batch = room.idOf(`${product}-A`);
      const { steps: [step] } = await order(product, 10, [name]);
      await room.receive('MAIN', [{ item: product, batch: `${product}-A`, quantity: 1 }]);
      const [{ id: movement }] = await room.rows('erp_stock_movement', { id: (await room.rows('erp_stock_movement_line', { batch }))[0].stock_movement });
      const undone = await room.press('erp_stock_movement', 'erp_reverse_movement', movement, 'manager');
      expect(undone.ok, said([undone])).toBe(true);
      let other = () => report(step, 5, makers[0], { batch_number: `${product}-A` });
      if (what.startsWith('Finish')) {
        const reported = await other();
        expect(reported.ok, said([reported])).toBe(true);
        const [{ id }] = await room.rows('erp_inspection', { source_record: reported.data.id });
        other = () => room.finish(id, inspectors[0], 2);
      }
      const answers = await Promise.all([jitter(40).then(() => room.press('erp_batch', 'erp_block_batch', batch, deciders[0], { why: 'It does not dry' })), jitter(40).then(other)]);
      expect(answers.every(({ ok }) => ok), said(answers)).toBe(true);
      const [row] = await room.rows('erp_batch', { id: batch });
      expect(row.blocked_since).not.toBeNull();
      expect(new Date(row.made_on).toISOString().slice(0, 10)).toBe(day());
      expect(await room.stateOf(product)).toMatchObject({ on_hand: name === 'Make' ? 5 : what.startsWith('Finish') ? 3 : 0 });
      return 'both';
    }), 600_000);

  it('a report of the last operation reversed while its second inspection is finished', () =>
    rounds(20, async () => {
      const product = await room.item({ plan: null });
      const { id: work_order, steps: [step] } = await order(product, 10, ['Inspected']);
      const reported = await report(step, 10, makers[0]);
      expect(reported.ok, said([reported])).toBe(true);
      const [first] = await room.rows('erp_inspection', { source_record: reported.data.id });
      const finished = await room.finish(first.id, inspectors[0], 4);
      expect(finished.ok, said([finished])).toBe(true);
      expect(await room.stateOf(product)).toMatchObject({ on_hand: 6 });
      const again = await room.press('erp_hold', 'erp_held_goods_inspect_again', finished.data.hold, deciders[0], { quantity: 4 });
      expect(again.ok, said([again])).toBe(true);
      const [{ id: second_id }] = await room.rows('erp_inspection', { hold: finished.data.hold });
      const [second, reversed] = await Promise.all([
        jitter(60).then(() => room.finish(second_id, inspectors[1], 1)), jitter(60).then(() => room.press('erp_production_report', 'erp_reverse_production_report', reported.data.id, 'production')),
      ]);
      expect(reversed.ok, said([reversed])).toBe(true);
      if (!second.ok) expect(second.code).toBe('INSPECTION_CLOSED');
      const state = await room.stateOf(product);
      expect(state.on_hand).toBe(0);
      expect(state.inspections.filter(({ status }) => ['open', 'in_progress'].includes(status))).toEqual([]);
      expect(state.holds.filter(({ status }) => status === 'open')).toEqual([]);
      expect(Number((await room.rows('erp_work_order_operation', { work_order }))[0].good_quantity)).toBe(0);
      return second.ok ? 'finished, then reversed' : 'reversed, and Finish refused';
    }), 600_000);

  it('Finish of an inspected operation beside five reports of the next', () =>
    rounds(20, async () => {
      const product = await room.item({ plan: null });
      const { steps } = await order(product, 10, ['Inspected first', 'Pack']);
      const reported = await report(steps[0], 10, makers[0]);
      expect(reported.ok, said([reported])).toBe(true);
      const [inspection] = await room.rows('erp_inspection', { source_record: reported.data.id });
      const start = later(20);
      const [finished, ...answers] = await Promise.all([start.then(() => room.finish(inspection.id, inspectors[0], 4)), ...makers.map((by) => start.then(() => jitter(1_500)).then(() => report(steps[1], 2, by)))]);
      expect(finished.ok, said([finished])).toBe(true);
      const { ok = 0, MORE_THAN_GIVEN: refused = 0 } = outcomes(answers);
      expect(ok + refused, said(answers)).toBe(5);
      expect(ok).toBeLessThanOrEqual(3); // 6 were passed on
      expect(await room.stateOf(product)).toMatchObject({ on_hand: ok * 2 });
      // Those who came before Finish try again: together they get exactly what was passed on.
      const retried = outcomes(await allAtOnce(makers, (by) => report(steps[1], 2, by)));
      expect([retried.ok ?? 0, retried.MORE_THAN_GIVEN]).toEqual([3 - ok, 2 + ok]);
      return `${ok} of 5 reports posted`;
    }), 600_000);

  // EX-06-173, with both at the same moment: the pieces of only one of them are wanted.
  it('Take Back beside the report that makes the pieces again', () =>
    rounds(20, async () => {
      const product = await room.item({ plan: null });
      const { id: work_order, steps: [step] } = await order(product, 10, ['Inspected', 'Pack']);
      const reported = await report(step, 10, makers[0]);
      expect(reported.ok, said([reported])).toBe(true);
      const finished = await room.finish((await room.rows('erp_inspection', { source_record: reported.data.id }))[0].id, inspectors[0], 2);
      const scrapped = await room.press('erp_hold', 'erp_held_goods_scrap', finished.data.hold, deciders[0], {});
      expect(scrapped.ok, said([scrapped])).toBe(true);
      const [{ id: decision }] = await room.rows('erp_hold_decision', { hold: finished.data.hold });
      const [back, again] = await Promise.all([jitter(60).then(() => room.press('erp_hold_decision', 'probe_take_back', decision, deciders[1])), jitter(60).then(() => report(step, 2, makers[1]))]);
      expect([back, again].filter(({ ok }) => ok), said([back, again])).toHaveLength(1);
      expect((back.ok ? again : back).code).toBe('MORE_THAN_WANTED');
      const [operation] = await room.rows('erp_work_order_operation', { work_order, operation_number: '10' });
      expect([operation.good_quantity, operation.scrapped_quantity, operation.to_inspect_quantity, operation.held_quantity].map(Number)).toEqual(back.ok ? [10, 0, 0, 2] : [10, 2, 2, 0]);
      return back.ok ? 'taken back, and the report refused' : 'made again, and Take Back refused';
    }), 600_000);

  // EX-06-176: the pieces are reserved when they come in, not when they are reported.
  it('Finish of pieces that are made for a sales order beside Confirm of another order', () =>
    rounds(20, async () => {
      const product = await room.item({ plan: null });
      const { lines: [sales_order_line] } = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: product, quantity: 10 }] });
      const { steps: [step] } = await order(product, 10, ['Inspected'], { sales_order_line });
      const reported = await report(step, 10, makers[0]);
      expect(reported.ok, said([reported])).toBe(true);
      const other = await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: product, quantity: 10 }] });
      const [{ id: inspection }] = await room.rows('erp_inspection', { source_record: reported.data.id });
      const answers = await Promise.all([jitter(60).then(() => room.finish(inspection, inspectors[0], 1)), jitter(60).then(() => room.press('erp_sales_order', 'erp_confirm_sales_order', other.id, 'sales'))]);
      expect(answers.every(({ ok }) => ok), said(answers)).toBe(true);
      const reserved = async (id: string) => Number((await room.rows('erp_sales_order_line', { id }))[0].reserved_quantity);
      expect([await reserved(sales_order_line), await reserved(other.lines[0])]).toEqual([9, 0]);
      const used = await room.press('erp_hold', 'erp_held_goods_use_as_is', answers[0].data.hold, deciders[0], { note: 'A scratch' });
      expect(used.ok, said([used])).toBe(true);
      expect(await reserved(sales_order_line)).toBe(10);
      return '9 for the order they were made for, then 10';
    }), 600_000);

  it('ten reports of the last operation at once into one batch, then their ten inspections', () =>
    rounds(5, async () => {
      const product = await room.item({ plan: null, batches: ['A'] });
      const { id: work_order, steps: [step] } = await order(product, 20, ['Inspected']);
      const by = [...makers, ...makers];
      const reports = await allAtOnce(by, (user) => report(step, 2, user, { batch_number: `${product}-A` }));
      const inspections = await room.rows('erp_inspection', { work_order });
      let next = 0;
      const finished = await allAtOnce([...inspectors, ...inspectors].slice(0, inspections.length), (user) => room.finish(inspections[next++].id, user, 1));
      const count = outcomes(reports).ok ?? 0;
      expect(outcomes(finished), said(finished)).toEqual({ ok: count });
      expect(await room.stateOf(product)).toMatchObject({ on_hand: count });
      return JSON.stringify(outcomes(reports));
    }), 600_000);

  it('a draft that Rework made posted while the hold is decided otherwise', () =>
    rounds(20, async () => {
      const [item, product] = [await room.item(), await room.item({ plan: null })];
      const { inspections: [inspection] } = await room.received([{ item, quantity: 10 }]);
      const { data: { hold } } = await room.finish(inspection.id, inspectors[0], 4);
      const { id: work_order } = await order(product, 4, ['Repair']);
      const drafted = await room.press('erp_hold', 'probe_rework', hold, deciders[0], { quantity: 4, work_order });
      expect(drafted.ok, said([drafted])).toBe(true);
      const [posted, decided] = await Promise.all([
        jitter(60).then(() => room.press('erp_material_issue', 'erp_post_material_issue', drafted.data.issue, 'clerk')), jitter(60).then(() => room.press('erp_hold', 'erp_held_goods_good_after_all', hold, deciders[1], { quantity: 1 })),
      ]);
      expect([posted, decided].filter(({ ok }) => ok), said([posted, decided])).toHaveLength(1);
      expect((posted.ok ? decided : posted).code).toBe(posted.ok ? 'HOLD_CLOSED' : 'HELD_GOODS_GONE');
      expect(await agrees(item)).toMatchObject(posted.ok ? { on_hand: 6, held: 0 } : { on_hand: 10, held: 3 });
      const [material] = await room.rows('erp_work_order_material', { work_order });
      expect(material ? Number(material.issued_quantity) : 0).toBe(posted.ok ? 4 : 0);
      return posted.ok ? 'posted, and the decision refused' : 'decided, and Post refused';
    }), 600_000);

  it('20 decisions of 3 on a hold of 20, beside Hold Goods on the same row', () =>
    rounds(3, async () => {
      const item = await room.item();
      const { inspections: [inspection] } = await room.received([{ item, quantity: 50 }]);
      const { data: { hold } } = await room.finish(inspection.id, inspectors[0], 20);
      const { balances: [balance] } = await room.stateOf(item);
      const [decisions, held] = await Promise.all([
        allAtOnce([...deciders, ...deciders, ...deciders, ...deciders], (by) => room.press('erp_hold', 'erp_held_goods_good_after_all', hold, by, { quantity: 3 })),
        allAtOnce(clerks, (by) => room.press('erp_stock_balance', 'erp_hold_goods', balance.id, by, { quantity: 10, reason: 'other', what_is_wrong: 'Wet' })),
      ]);
      expect(outcomes(decisions), said(decisions)).toEqual({ ok: 6, HOLD_HAS_LESS: 14 });
      const kept = outcomes(held).ok;
      expect(kept).toBeGreaterThanOrEqual(3); // 30 were usable from the start, and up to 18 more came with the decisions
      expect(await agrees(item)).toMatchObject({ on_hand: 50, held: 2 + kept * 10 });
      return `6 decided, ${kept} of 5 holds made`;
    }), 600_000);
});
