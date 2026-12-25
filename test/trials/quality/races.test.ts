import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Answer, User } from '../../kit/app';
import { allAtOnce, outcomes } from '../../kit/concurrency';
import { day } from '../../fixtures/stock-company';
import { workshop } from '../../making/workshop';
import { runProbes, type Probes } from './room';

const later = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));
const jitter = (most: number) => later(Math.random() * most);
const said = (answers: Answer[]) => answers.map(({ code, message }) => `${code} ${message}`).join();

// The races under *To try in the skeleton PR* of docs/stages/06-quality/design.md, with the probes beside this file. What came out is in docs/stages/06-quality/trials.md.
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
  };
  const order = async (product: string, quantity: number, operations: string[], others = {}) => {
    const { id } = await making.draftWorkOrder({ product, quantity, ...others });
    const steps: string[] = [];
    for (const [i, name] of operations.entries()) steps.push((await room.create('production', 'erp_work_order_operation', { work_order: id, operation_number: (i + 1) * 10, name, reported: true })).id);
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
        jitter(60).then(() => room.press('erp_inspection', 'probe_split', inspection.id, inspectors[0], { quantity: 20 })), jitter(60).then(() => room.press('erp_purchase_receipt', 'erp_reverse_receipt', id, 'manager')),
      ]);
      expect(reversed.ok, said([reversed])).toBe(true);
      if (!split.ok) expect(split.code).toBe('INSPECTION_CLOSED');
      const state = await agrees(item);
      expect([state.on_hand, state.waiting]).toEqual([0, 0]);
      expect(state.inspections.map(({ status }) => status)).toEqual(split.ok ? ['cancelled', 'cancelled'] : ['cancelled']);
      return split.ok ? 'split, then reversed' : 'reversed, and Split refused';
    }), 600_000);

  it('Accept by two people with overlapping ticks', () =>
    rounds(5, async () => {
      const items = await Promise.all(Array.from({ length: 12 }, () => room.item()));
      const { inspections } = await room.received(items.map((item) => ({ item, quantity: 10 })));
      const ids = inspections.map(({ id }) => id);
      const answers = await Promise.all([room.accept(ids.slice(0, 9), inspectors[0]), room.accept(ids.slice(3).reverse(), inspectors[1])]);
      expect(outcomes(answers), said(answers)).toEqual({ ok: 2 });
      expect(answers.reduce((sum, { data }) => sum + data.done, 0)).toBe(12);
      expect(answers.reduce((sum, { data }) => sum + data.left_alone, 0)).toBe(6);
      for (const item of items) expect(await agrees(item)).toMatchObject({ on_hand: 10, waiting: 0, held: 0 });
      return 'each inspection finished once';
    }), 600_000);

  // The name of the operation says when the report dates its batch: before the balance rows, as the design has it, or after them, as stage 4 does now.
  it.each([['before'], ['after']])('Block Batch beside a report that dates the batch %s its balances', (when) =>
    rounds(20, async () => {
      const product = await room.item({ plan: null, batches: ['A'] });
      const batch = room.idOf(`${product}-A`);
      const { steps: [step] } = await order(product, 10, [`Make, batch ${when}`]);
      // The row of the batch is there already, so that Block Batch and the report have both rows to take.
      await room.receive('MAIN', [{ item: product, batch: `${product}-A`, quantity: 1 }]);
      const [{ id: movement }] = await room.rows('erp_stock_movement', { id: (await room.rows('erp_stock_movement_line', { batch }))[0].stock_movement });
      const undone = await room.press('erp_stock_movement', 'erp_reverse_movement', movement, 'manager');
      expect(undone.ok, said([undone])).toBe(true);
      const answers = await Promise.all([
        jitter(40).then(() => room.press('erp_batch', 'probe_block', batch, deciders[0])), jitter(40).then(() => report(step, 5, makers[0], { batch_number: `${product}-A` })),
      ]);
      const [blocked, reported] = answers;
      const ended = answers.filter((answer) => !answer.ok).map(({ code, status }) => code ?? status).join();
      if (when === 'before') expect(ended, said(answers)).toBe('');
      const [row] = await room.rows('erp_batch', { id: batch });
      if (blocked.ok) expect(row.blocked_since).not.toBeNull();
      if (reported.ok) expect(new Date(row.made_on).toISOString().slice(0, 10)).toBe(day());
      return ended ? `refused: ${ended}` : `both, and Block saw ${blocked.data.on_hand}`;
    }), 600_000);

  it('Finish that reserves for a sales order beside Confirm of another order', () =>
    rounds(20, async () => {
      const item = await room.item();
      const waits = await room.confirmed('sales', { with: 'NORTH', lines: [{ item, quantity: 10 }] });
      const other = await room.draftOrder('sales', { with: 'SOUTH', lines: [{ item, quantity: 15 }] });
      const { inspections: [inspection] } = await room.received([{ item, quantity: 12, sales_order_line: waits.lines[0] }]);
      const [finished, confirmed] = await Promise.all([
        jitter(60).then(() => room.finish(inspection.id, inspectors[0], 1)), jitter(60).then(() => room.press('erp_sales_order', 'erp_confirm_sales_order', other.id, 'sales')),
      ]);
      expect([finished.ok, confirmed.ok], said([finished, confirmed])).toEqual([true, true]);
      expect(await agrees(item)).toMatchObject({ on_hand: 12, waiting: 0, held: 1 });
      const [[bought], [free]] = await Promise.all([waits, other].map(({ lines: [id] }) => room.rows('erp_sales_order_line', { id })));
      // Whoever the goods were bought for has them, whoever was first, and the other gets what is free: never more than is usable.
      expect(Number(bought.reserved_quantity)).toBe(10);
      expect([0, 1]).toContain(Number(free.reserved_quantity));
      return Number(free.reserved_quantity) ? 'Finish, then Confirm' : 'Confirm, then Finish';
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
      const again = await room.press('erp_hold', 'probe_decide', finished.data.hold, deciders[0], { decision: 'inspect_again', quantity: 4 });
      expect(again.ok, said([again])).toBe(true);
      const [second, reversed] = await Promise.all([
        jitter(60).then(() => room.finish(again.data.inspection, inspectors[1], 1)), jitter(60).then(() => room.press('erp_production_report', 'erp_reverse_production_report', reported.data.id, 'production')),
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

  it('a line that names a hold is posted while the hold is decided otherwise', () =>
    rounds(20, async () => {
      const item = await room.item();
      const { inspections: [inspection] } = await room.received([{ item, quantity: 20 }]);
      const finished = await room.finish(inspection.id, inspectors[0], 8);
      const hold = finished.data.hold;
      // As Return to Supplier will make it: nobody writes the hold of a line by hand.
      const draft = await room.draft({ type: 'issue', reason: 'returned_to_supplier', from: 'MAIN', supplier: room.idOf('MILL'), lines: [{ item, quantity: 8 }] });
      await room.app.database.query(`update erp_stock_movement_line set hold = '${hold}' where id = '${draft.lines[0]}'`);
      const [posted, decided] = await Promise.all([jitter(60).then(() => room.post(draft.id, clerks[0])), jitter(60).then(() => room.press('erp_hold', 'probe_decide', hold, deciders[0], { decision: 'use_as_is', quantity: 5 }))]);
      expect(outcomes([posted, decided]).ok, said([posted, decided])).toBe(1);
      const refused = posted.ok ? decided : posted;
      expect(['HOLD_CLOSED', 'HOLD_HAS_LESS']).toContain(refused.code);
      expect(await agrees(item)).toMatchObject(posted.ok ? { on_hand: 12, held: 0 } : { on_hand: 20, held: 3 });
      return posted.ok ? 'posted, and the decision refused' : 'decided, and the posting refused';
    }), 600_000);

  it('20 decisions of 3 on a hold of 20, beside Hold Goods on the same row', () =>
    rounds(3, async () => {
      const item = await room.item();
      const { inspections: [inspection] } = await room.received([{ item, quantity: 50 }]);
      const { data: { hold } } = await room.finish(inspection.id, inspectors[0], 20);
      const { balances: [balance] } = await room.stateOf(item);
      const [decisions, held] = await Promise.all([
        allAtOnce([...deciders, ...deciders, ...deciders, ...deciders], (by) => room.press('erp_hold', 'probe_decide', hold, by, { decision: 'good_after_all', quantity: 3 })),
        allAtOnce(clerks, (by) => room.press('erp_stock_balance', 'probe_hold', balance.id, by, { quantity: 10, what: 'Wet', responsible: room.people.Ana })),
      ]);
      expect(outcomes(decisions), said(decisions)).toEqual({ ok: 6, HOLD_HAS_LESS: 14 });
      const kept = outcomes(held).ok;
      expect(kept).toBeGreaterThanOrEqual(3); // 30 were usable from the start, and up to 18 more came with the decisions
      expect(await agrees(item)).toMatchObject({ on_hand: 50, held: 2 + kept * 10 });
      return `6 decided, ${kept} of 5 holds made`;
    }), 600_000);
});
