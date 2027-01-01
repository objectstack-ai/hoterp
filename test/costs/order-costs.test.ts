import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { day } from '../fixtures/stock-company';
import { counted } from '../../src/logic/amounts';
import type { Ctx } from '../../src/logic/context';
import { averageWithout } from '../../src/logic/costs/average';
import { ProductionLossViews, WorkOrderCostViews } from '../../src/views/costs.view';
import { IN_PARTS, NEVER_A_TURN, NIGHT_WITHOUT_TURN, NO_TURN, ONE_TURN, OTHERS_FIRST } from './costing-room';
import { openOrderCosts } from './order-costs-room';

/** Rules 129 to 133 of docs/stages/04/design.md, in the app. The job runs after every posting, as *Cost (part 4C)* of the examples says. */
describe('What a product costs', () => {
  let room: Awaited<ReturnType<typeof openOrderCosts>>;
  const T = day(0);
  beforeAll(async () => {
    room = await openOrderCosts();
    await room.currency('USD');
  });
  afterAll(() => room?.close());
  beforeEach(() => room.start());
  afterEach(async () => {
    await room.addsUp();
    await room.workAddsUp();
    await room.run();
    const before = await room.everything();
    await room.earlier(10);
    await room.run();
    expect(await room.everything()).toEqual(before); // another run changes nothing
    for (const job of [undefined, IN_PARTS] as const) {
      await room.forget();
      await room.run(job);
      expect(await room.everything()).toEqual(before); // and neither does one that works everything out at once, or in parts of a few rows
    }
    vi.useRealTimers();
  });
  const tomorrow = () => vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 86_400_000 });

  /** EX-04-60 up to both Assembles. */
  const desks = async () => {
    await room.full();
    const { id } = await room.released('DESK', 10);
    await room.run();
    await room.issued(id, [{ item: 'LEG', quantity: 2 }]);
    await room.did(id, 10, 10, 130);
    return id;
  };

  it('EX-04-60, EX-04-61, EX-04-99, EX-04-149: what ten desks cost, what is in progress until then, and a bill that is higher', async () => {
    const order = await desks();
    expect(await room.costOf(order)).toEqual({ material: 305, work: 78, total: 383, made_value: 0, in_progress: 383 });
    const six = await room.did(order, 20, 6, 20);
    expect(await room.costOf(order)).toMatchObject({ total: 391, made_value: 232.2, in_progress: 158.8 });
    const four = await room.did(order, 20, 4, 13);
    expect(await room.costOf(order)).toMatchObject({ total: 396.2, made_value: 387, in_progress: 9.2 });
    /** What *What It Costs* ticks as expected: until Finish. */
    const expectedOnThePage = async () => {
      const [{ id }] = await room.rows('erp_item_cost', { item: room.idOf('DESK') });
      const answer = await room.press('erp_item_cost', 'erp_what_it_costs', id, 'accounts');
      return answer.data.came_in.map(({ expected }: { expected?: string }) => expected);
    };
    expect(await expectedOnThePage()).toEqual(['✓', '✓']);
    expect([await room.valued(six), await room.valued(four)]).toEqual([{ material: [180, 0], work: [52.2, 0] }, { material: [120, 0], work: [34.8, 0] }]);
    await room.finished(order);
    expect([await room.valued(six), await room.valued(four)]).toEqual([{ material: [180, 3], work: [52.2, 2.52] }, { material: [120, 2], work: [34.8, 1.68] }]);
    expect(await room.costOf(order)).toEqual({ material: 305, work: 91.2, total: 396.2, made_value: 396.2, in_progress: null });
    expect(await room.inStock('DESK')).toEqual([10, 396.2]);
    const quantities = (await Promise.all([six, four].map((id) => room.rowsOf(id)))).map((rows) => rows.map(({ kind, expected, quantity }) => [kind, Boolean(expected), Number(quantity)]).sort());
    expect(quantities).toEqual([6, 4].map((pieces) => [['material', false, 0], ['material', true, pieces], ['work', false, 0], ['work', true, 0]]));
    expect(await room.lost()).toEqual([]);
    expect((await room.itemCosts()).get('DESK')!.cost_missing).toBe(false);
    expect(await expectedOnThePage()).toEqual([undefined, undefined]);

    // EX-04-61: each of the ten tops cost 1.00 more, as a cost entry has it here.
    const [top] = await room.rows('erp_stock_ledger', { item: room.idOf('TOP'), reason: 'purchase' });
    await room.seed('erp_value_ledger', {
      value_date: T, item: top.item, stock_ledger: top.id, ledger_date: String(top.ledger_date).slice(0, 10), quantity: 0, unit: top.unit, amount: 1000, kind: 'added', expected: false,
      source_object: top.source_object, source_record: top.source_record, source_document_number: top.source_document_number, posted_at: new Date().toISOString(),
    });
    await room.run();
    expect([await room.valued(six), await room.valued(four)]).toEqual([{ material: [180, 9], work: [52.2, 2.52] }, { material: [120, 6], work: [34.8, 1.68] }]);
    expect(await room.inStock('DESK')).toEqual([10, 406.2]);
  });

  it('EX-04-157: a cent that does not divide, shared step by step', async () => {
    await room.receive(day(-3), 'LEG', 100, 2.5);
    const { id } = await room.released('TOP', 3, { lines: [{ item: 'LEG', base_quantity: 1, how_taken: 'when_reported' }], steps: [{ operation_number: 10, name: 'Make', reported: true }] });
    const reports = [];
    for (let i = 0; i < 3; i++) reports.push(await room.did(id, 10, 1));
    await room.issued(id, [{ item: 'LEG', quantity: 1 }]);
    await room.finished(id);
    expect(await Promise.all(reports.map(async (report) => (await room.valued(report)).material))).toEqual([[2.5, 0.83], [2.5, 0.84], [2.5, 0.83]]);
  });

  it('EX-04-157, the second order: less than a cent for each', async () => {
    await room.receive(day(-3), 'LEG', 9, 0.01);
    const { id } = await room.released('TOP', 12, { lines: [], steps: [{ operation_number: 10, name: 'Make', reported: true }] });
    const reports = [];
    for (const pieces of [2, 6, 1, 2, 1]) reports.push(await room.did(id, 10, pieces));
    await room.issued(id, [{ item: 'LEG', quantity: 9 }]);
    await room.finished(id);
    expect(await Promise.all(reports.map(async (report) => (await room.valued(report)).material))).toEqual([[0, 0.02], [0, 0.04], [0, 0.01], [0, 0.01], [0, 0.01]]);
  });

  it('EX-04-63: nothing came of it', async () => {
    await room.full();
    const { id } = await room.released('DESK', 1);
    await room.did(id, 10, 0, 30, { scrapped_quantity: 1, scrap_reason: 'work' });
    expect(await room.costOf(id)).toMatchObject({ in_progress: 48 });
    expect(await room.lost()).toEqual([]);
    await room.finished(id);
    expect([await room.costOf(id), await room.lost()]).toEqual([{ material: 30, work: 18, total: 48, made_value: 0, in_progress: null }, [['nothing_made', 48]]]);
    await room.reopen(id);
    await room.run();
    expect([(await room.costOf(id)).in_progress, await room.lost()]).toEqual([48, []]);
  });

  it('the amounts are for who holds See and enter costs, whoever reads the rows', async () => {
    const order = await desks();
    await room.did(order, 20, 6, 20);
    await room.finished(order);
    const { id: lost } = await room.released('DESK', 1);
    await room.did(lost, 10, 0, 30, { scrapped_quantity: 1, scrap_reason: 'work' });
    await room.finished(lost);
    await room.amountsAreHidden([['erp_work_order_cost', WorkOrderCostViews], ['erp_production_loss', ProductionLossViews]]);
  });

  it('EX-04-64, EX-04-109: a new rate, and a report reversed at another rate', async () => {
    await room.full();
    const { id } = await room.released('DESK', 10);
    const first = await room.did(id, 10, 5, 60);
    await room.rates({ BENCH: 40 });
    const second = await room.did(id, 10, 5, 60);
    expect((await room.costOf(id)).work).toBe(76);
    await room.undo(first);
    expect((await room.costOf(id)).work).toBe(40);
    await room.undo(second);
    expect(await room.costOf(id)).toMatchObject({ material: 0, work: 0, in_progress: 0 });
  });

  it('EX-04-65: rework and its value', async () => {
    await room.receive(day(-1), 'DESK', 3, 40);
    await room.receive(day(-1), 'OIL', 5, 10);
    const { id } = await room.released('DESK', 2, { lines: [{ item: 'DESK', base_quantity: 1, how_taken: 'by_hand' }, { item: 'OIL', base_quantity: 0.2, how_taken: 'when_reported' }], steps: [{ operation_number: 10, name: 'Make', reported: true }] });
    const issue = await room.issued(id, [{ item: 'DESK', quantity: 2 }]);
    await room.did(id, 10, 2);
    await room.finished(id);
    expect([await room.worth(issue, T), await room.costOf(id), await room.inStock('DESK')]).toEqual([-80, { material: 84, work: 0, total: 84, made_value: 84, in_progress: null }, [3, 124]]);
    expect(await room.lost()).toEqual([]);
  });

  it('EX-04-97: finished twice', async () => {
    const order = await desks();
    const six = await room.did(order, 20, 6, 20);
    await room.finished(order);
    expect(await room.valued(six)).toEqual({ material: [180, 125], work: [52.2, 33.8] });
    await room.reopen(order);
    await room.run();
    expect(await room.valued(six)).toEqual({ material: [180, 125], work: [52.2, 33.8] }); // they stay until the next Finish
    await room.release(order);
    const four = await room.did(order, 20, 4, 13);
    expect(await room.costOf(order)).toMatchObject({ in_progress: -149.6 });
    await room.finished(order);
    expect([await room.valued(six), await room.valued(four)]).toEqual([{ material: [180, 3], work: [52.2, 2.52] }, { material: [120, 2], work: [34.8, 1.68] }]);
    expect(await room.inStock('DESK')).toEqual([10, 396.2]);
  });

  it('EX-04-98: three from four boards', async () => {
    await room.receive(day(-3), 'BOARD', 4, 25);
    await room.activeBill({ item: 'TOP', makes: 3, lines: [{ item: 'BOARD', quantity: 4, how_taken: 'when_reported' }] });
    const { id } = await room.released('TOP', 3);
    const reports = [await room.did(id, 10, 2), await room.did(id, 10, 1)];
    await room.finished(id);
    expect(await Promise.all(reports.map(async (report) => (await room.valued(report)).material))).toEqual([[66.67, 0], [33.33, 0]]);
    expect(await room.costOf(id)).toMatchObject({ material: 100, made_value: 100 });
  });

  it('EX-04-107: released again before the job ran', async () => {
    await room.full();
    await room.run();
    const { id } = await room.released('DESK', 10);
    await room.issued(id, [{ item: 'LEG', quantity: 2 }]);
    const work = async (number: number, good_quantity: number, minutes: number) => {
      const report = await room.create('shopFloor', 'erp_production_report', { work_order: id, operation: (await room.operation(id, number)).id, good_quantity, minutes });
      await room.good(room.press('erp_production_report', 'erp_post_production_report', report.id, 'shopFloor'));
      return report.id as string;
    };
    await work(10, 10, 130);
    const six = await work(20, 6, 20);
    await room.reopen(id);
    expect((await room.edit('erp_work_order', id, { quantity: 12 })).ok).toBe(true);
    await room.release(id);
    await room.run();
    const [cost] = await room.rows('erp_work_order_cost', { work_order: id });
    expect([cost.expected_material, cost.expected_work, cost.expected_quantity].map(Number)).toEqual([360, 103.8, 12]);
    expect(await room.valued(six)).toEqual({ material: [180, 0], work: [51.9, 0] });
  });

  it('EX-04-149, in the other case: a report that is reversed keeps the pieces of its row', async () => {
    const order = await desks();
    await room.did(order, 20, 6, 20);
    const four = await room.did(order, 20, 4, 13);
    await room.undo(four);
    const rows = await room.rowsOf(four);
    const pieces = (kind: string) => rows.filter((row) => row.kind === kind).map(({ quantity }) => Number(quantity)).filter(Boolean).sort();
    expect([pieces('material'), pieces('average')]).toEqual([[-4, 4], [4]]);
    expect((await room.inStock('DESK'))[0]).toBe(6);
  });

  it('a report that is reversed before the job has met it is worth the average of its item, and nothing is expected of it (rule 130)', async () => {
    await room.receive(day(-6), 'DESK', 10, 100);
    await room.receive(day(-6), 'LEG', 10, 7);
    const { id: work_order } = await room.released('DESK', 2, { lines: [{ item: 'LEG', base_quantity: 1, how_taken: 'by_hand' }], steps: [{ operation_number: 10, name: 'Make', reported: true }] });
    const { id: report } = await room.create('shopFloor', 'erp_production_report', { work_order, operation: (await room.operation(work_order, 10)).id, good_quantity: 2, report_date: day(-3) });
    await room.good(room.press('erp_production_report', 'erp_post_production_report', report, 'shopFloor'));
    await room.good(room.press('erp_production_report', 'erp_reverse_production_report', report, 'production', { report_date: day(-1) }));
    await room.run();
    // 2 DESK at 100.00 each, and not at the 7.00 of their LEG. They leave again with the reversal.
    expect((await room.rowsOf(report)).map(({ kind, expected, quantity, amount }) => [kind, Boolean(expected), Number(quantity), Number(amount)])).toEqual([['average', false, 2, 200]]);
    expect(await room.inStock('DESK')).toEqual([10, 1000]);
  });

  /** A rework order: DESK by hand, and no minutes. */
  const rework = async (quantity: number) => (await room.released('DESK', quantity, { lines: [{ item: 'DESK', base_quantity: 1, how_taken: 'by_hand' }], steps: [{ operation_number: 10, name: 'Make', reported: true }] })).id;

  /**
   * While the orders take turns, only what they need of the item is written: what was sold gets its cost once, when all of them have theirs.
   *
   * The first is expected to cost the average without either report: (30.00 + 80.00) ÷ 7. So on day −4 there are 6 of 50.00 + 15.71, of which 2 are sold, and on day −3 8 of 43.81 + 80.00, of which 1 is. The second uses 1 of
   * the 7 of 108.33 and is expected to cost as much. Of the 7 that are there again 2 are sold, and the day after 1 of 5 of 77.37.
   */
  it('what was sold between two reworks gets its cost once, after both', async () => {
    await room.receive(day(-6), 'DESK', 6, 10);
    await room.receive(day(-3), 'DESK', 4, 20);
    const orders = [await rework(1), await rework(1)];
    for (const [i, order] of orders.entries()) {
      const date = day(-4 + 2 * i);
      await room.leave(date, 'DESK', 1);
      await room.issued(order, [{ item: 'DESK', quantity: 1 }], { date });
      await room.leave(date, 'DESK', 1);
      await room.did(order, 10, 1, null, { report_date: date });
      await room.leave(day(-3 + 2 * i), 'DESK', 1);
    }
    await room.run();
    const sold = (await room.rows('erp_value_ledger', { source_object: 'erp_stock_movement' })).filter(({ quantity }) => Number(quantity) < 0);
    expect(sold.map(({ amount }) => Number(amount)).sort()).toEqual([-10.95, -10.95, -15.47, -15.48, -15.48, -15.48]);
    expect([await expectedFor(orders[0]!), await expectedFor(orders[1]!)]).toEqual([15.71, 15.48]);
    expect(await room.inStock('DESK')).toEqual([4, 61.9]);
  });

  /** So many orders, each of which used 1 DESK and made 1 of it the day before yesterday. The job has met none of them. */
  const reworked = async (number: number) => {
    await room.receive(day(-3), 'DESK', number, 10);
    await room.run();
    const orders = [];
    for (let i = 0; i < number; i++) orders.push(await rework(1));
    for (const work_order of orders) await usedAndMade(work_order, day(-2));
    return orders;
  };
  /** The order used 1 of each of these and made 1 DESK on that day. ⛔ Not by `did`: that lets the job run. */
  const usedAndMade = async (work_order: string, date: string, items = ['DESK']) => {
    await room.issued(work_order, items.map((item) => ({ item, quantity: 1 })), { date });
    const { id } = await room.create('shopFloor', 'erp_production_report', { work_order, operation: (await room.operation(work_order, 10)).id, good_quantity: 1, report_date: date });
    await room.good(room.press('erp_production_report', 'erp_post_production_report', id, 'shopFloor'));
  };
  const later = () => vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 10 * 60_000 });
  const runsEnded = async () => Number((await room.itemCosts()).get('DESK')!.runs_ended ?? 0);

  it('an item of which no run has time for even one turn is left out after two, and tried at night', async () => {
    const orders = await reworked(2);
    await room.run(NO_TURN);
    expect(await runsEnded()).toBe(1);
    await room.run(NO_TURN);
    expect(await runsEnded()).toBe(2);
    expect(await room.failing()).toContain('The cost of DESK was not worked out: 2 runs ended while they were at it');
    await room.run('erp_work_out_costs_again');
    await room.run();
    expect(await runsEnded()).toBe(0);
    for (const order of orders) expect(await expectedFor(order)).toBe(10);
    expect(await room.inStock('DESK')).toEqual([2, 20]);
  });

  it('an item is not left out while each run has time for one more turn, also after one that had none', async () => {
    const orders = await reworked(4);
    const made = async () => (await room.rows('erp_value_ledger', { source_object: 'erp_production_report' })).length;
    await room.run(NO_TURN);
    for (const turns of [1, 2, 3]) {
      await room.run(ONE_TURN);
      expect([await made(), await runsEnded()]).toEqual([turns, 0]);
    }
    await room.run();
    for (const order of orders) expect(await expectedFor(order)).toBe(10);
    expect(await room.inStock('DESK')).toEqual([4, 40]);
  });

  it('nor while each run works out what one more order is expected to cost, of those that made nothing yet', async () => {
    await room.receive(day(-3), 'DESK', 10, 10);
    await room.run();
    const orders = [await rework(1), await rework(1), await rework(1)];
    await usedAndMade(orders[2]!, day(-2));
    for (const expected of [[10, null, null], [10, 10, null], [10, 10, 10]]) {
      await room.run(ONE_TURN);
      expect([await Promise.all(orders.map(expectedFor)), await runsEnded()]).toEqual([expected, 0]);
    }
    await room.run();
    expect(await room.inStock('DESK')).toEqual([10, 100]);
  });

  it('nor when other orders took the time before the first turn, which does not begin the count anew either', async () => {
    await room.forgetMadeFrom();
    await room.receive(day(-3), 'LEG', 10, 1);
    const [order] = await reworked(1);
    /** One that takes no turn. */
    const other = () => room.released('TOP', 1, { lines: [{ item: 'LEG', base_quantity: 1, how_taken: 'by_hand' }], steps: [{ operation_number: 10, name: 'Make', reported: true }] });
    for (const [job, ended] of [[OTHERS_FIRST, 0], [OTHERS_FIRST, 0], [NO_TURN, 1], [OTHERS_FIRST, 1]] as const) {
      const { id } = await other();
      await room.run(job);
      expect(await runsEnded()).toBe(ended);
      if (job === OTHERS_FIRST) expect([await expectedFor(id), await expectedFor(order!)]).toEqual([1, null]);
    }
    // Also one that had its expected cost before, and only used something since (#976).
    const { id } = await other();
    await room.run(OTHERS_FIRST);
    later();
    await room.issued(id, [{ item: 'LEG', quantity: 1 }], { date: day(-2) });
    await room.run(OTHERS_FIRST);
    expect([await expectedFor(order!), await runsEnded()]).toEqual([null, 1]);
    await room.run();
    expect([await expectedFor(order!), await runsEnded()]).toEqual([10, 0]);
    expect(await room.inStock('DESK')).toEqual([1, 10]);
  });

  /** An order in progress used DESK, so each run that is stopped is led to it again by what DESK is worth for now, and works it out again. Nothing is posted between the runs, so nobody else took the time. */
  it('an item is left out also when each run does the same orders again before the first turn', async () => {
    await room.receive(day(-8), 'DESK', 10, 10);
    await room.run();
    const a = await rework(2);
    await usedAndMade(a, day(-7));
    await room.issued(a, [{ item: 'DESK', quantity: 1 }], { date: day(-6) });
    const c = await rework(2);
    for (let i = 0; i < 2; i++) {
      await room.run();
      later();
    }
    await room.issued(c, [{ item: 'DESK', quantity: 1 }], { date: day(-3) });
    await usedAndMade(await rework(1), day(-5));
    later();
    const ended = [];
    for (let i = 0; i < 4; i++) {
      await room.failing(NEVER_A_TURN);
      ended.push(await runsEnded());
      later();
    }
    // The first works out what is new of them.
    expect(ended).toEqual([0, 1, 2, 2]);
    // And the night does it.
    await room.failing('erp_work_out_costs_again');
    await room.run();
    expect([await runsEnded(), await room.inStock('DESK')]).toEqual([0, [8, 80]]);
  });

  /**
   * 10 at 10.00, of which 1 was reworked and 3 are sold. Another order used 1 and a LEG at 1.00, and nobody knows what LEG costs until the night: then it made 1 of 11.00, and the 3 are of 10 that are worth 101.00. Until then
   * they are of 9 of 90.00, without that one. Where the item has many rows that one is there, at the average of its day as whatever has no cost: 10 of 100.00.
   */
  it.each([[undefined, [6, 60]], [IN_PARTS, [7, 70]]] as const)('what was sold has its cost at once, also while an order of the circle waits for a material that is left out: %s', async (job, stock) => {
    await room.forgetMadeFrom();
    await room.receive(day(-6), 'DESK', 10, 10);
    await room.receive(day(-6), 'LEG', 10, 1);
    await room.run();
    later();
    const [one, other] = [await rework(1), (await room.released('DESK', 1, { lines: ['DESK', 'LEG'].map((item) => ({ item, base_quantity: 1, how_taken: 'by_hand' })), steps: [{ operation_number: 10, name: 'Make', reported: true }] })).id];
    await usedAndMade(one, day(-3));
    await usedAndMade(other, day(-3), ['DESK', 'LEG']);
    const sold = (await room.leave(day(-2), 'DESK', 3)).id;
    await room.write('erp_item_cost', { id: (await room.itemCosts()).get('LEG')!.id, runs_ended: 2 });
    for (let i = 0; i < 2; i++) {
      expect(await room.failing(job)).toContain('The cost of LEG was not worked out');
      expect([await room.worth(sold, T), await expectedFor(one), await expectedFor(other)]).toEqual([-30, 10, null]);
      expect(await room.inStock('DESK')).toEqual(stock);
      later();
    }
    await room.run('erp_work_out_costs_again');
    later();
    await room.run();
    expect([await room.worth(sold, T), await expectedFor(one), await expectedFor(other)]).toEqual([-30.3, 10, 11]);
    expect(await room.inStock('DESK')).toEqual([7, 70.7]);
  });

  /** 10 at 10.00 and, seen later, 10 at 40.00 of the day after: so the 2 that were sold then cost 25.00 each and not 10.00. */
  const soldTooCheap = async () => {
    await room.receive(day(-6), 'DESK', 10, 10);
    const sold = (await room.leave(day(-4), 'DESK', 2)).id;
    for (let i = 0; i < 2; i++) {
      await room.run();
      later();
    }
    expect(await room.worth(sold, T)).toBe(-20);
    return { sold, late: (await room.receive(day(-5), 'DESK', 10, 40)).id };
  };

  it('what only the night finds is not lost when its time is over before the first turn', async () => {
    const { sold, late } = await soldTooCheap();
    // By a server that hung: posted long before the item was valued, and seen only now.
    for (const object of ['erp_stock_ledger', 'erp_value_ledger']) for (const { id } of await room.rows(object, { source_record: late })) await room.write(object, { id, posted_at: new Date(Date.now() - 3 * 3_600_000).toISOString() });
    await room.run();
    expect(await room.worth(sold, T)).toBe(-20);
    later();
    const order = await rework(1);
    await usedAndMade(order, day(-2));
    await room.run(NIGHT_WITHOUT_TURN);
    expect(await expectedFor(order)).toBeNull();
    later();
    await room.run();
    // On its own day, so that it is right in accounts that are closed through it.
    expect([await room.worth(sold, day(-4)), await room.worth(sold, T), await expectedFor(order)]).toEqual([-50, -50, 25]);
    expect(await room.inStock('DESK')).toEqual([18, 450]);
  });

  // An item that was valued before there was a *Looked At* has none (#976).
  it.each([[false], [true]])('a night that did not get to the end looks a day back, and the next ones no further: Close Accounts would wait for what is long valued. From an earlier version: %s', async (old) => {
    const [order] = await reworked(1);
    if (old) await room.write('erp_item_cost', { id: (await room.itemCosts()).get('DESK')!.id, looked_at: null });
    const looksFrom = [];
    for (let night = 0; night < 3; night++) {
      later();
      await room.run(NIGHT_WITHOUT_TURN);
      const { id, looked_at, valued_through } = (await room.itemCosts()).get('DESK')!;
      looksFrom.push(Math.round((Number(new Date(looked_at)) - Number(new Date(valued_through))) / 3_600_000));
      // An order that waits for something else does not count as a run that ended.
      await room.write('erp_item_cost', { id, runs_ended: null });
    }
    expect(looksFrom).toEqual([24, 24, 24]);
    later();
    await room.run();
    expect(await expectedFor(order!)).toBe(10);
    expect(await room.inStock('DESK')).toEqual([1, 10]);
  });

  /** LEG has its cost only at the end of the night, so the order that used it still waits. Of DESK, which it makes and can use, nothing is missing that is dated in the month. */
  it('Close Accounts waits for no item of which a night found nothing missing, while an order of the next month waits for its material (rule 88, #976)', async () => {
    await room.receive(day(-6), 'DESK', 10, 10);
    await room.receive(day(-6), 'LEG', 10, 1);
    await room.earlier(20 * 60);
    await room.run();
    await room.earlier(12 * 60);
    const { id } = await room.released('DESK', 1, { lines: ['DESK', 'LEG'].map((item) => ({ item, base_quantity: 1, how_taken: 'by_hand' })), steps: [{ operation_number: 10, name: 'Make', reported: true }] });
    await usedAndMade(id, day(-2), ['LEG']);
    later();
    await room.write('erp_item_cost', { id: (await room.itemCosts()).get('LEG')!.id, runs_ended: 2 });
    await room.failing('erp_work_out_costs_again');
    expect(await expectedFor(id)).toBeNull();
    await room.closeThrough(day(-5));
    const { ok, message } = await room.call('accountsManager', 'POST', '/actions/erp_accounts_closing/erp_close_accounts', { params: { closed_through: day(-5) } });
    expect([ok, message]).toEqual([false, expect.stringMatching(/^The cost of these items is still being worked out: LEG\. Try again in \d+ minutes\.$/)]);
  });

  it('an order is expected to cost what is right for everything that was sold before it, also what is written only after its turn', async () => {
    const { sold } = await soldTooCheap();
    const order = await rework(1);
    await usedAndMade(order, day(-2));
    await room.run();
    expect([await room.worth(sold, day(-4)), await expectedFor(order)]).toEqual([-50, 25]);
    expect(await room.inStock('DESK')).toEqual([18, 450]);
  });

  /**
   * 6 at 10.00. 1 is sold, and on the next day twice 1: 3 are left. With 3 at 20.00 they are 6 of 90.00. Then 1 is sold and 2, so 3 of 45.00 are left. On the day after 1 comes in at 30.00, and the 2 come back at the 30.00
   * at which they had left: 6 of 105.00.
   */
  it('orders take turns also where the item is read in parts of a few rows, and what came back counts for itself', async () => {
    await room.receive(day(-8), 'DESK', 6, 10);
    for (const date of [day(-7), day(-6), day(-6)]) await room.leave(date, 'DESK', 1);
    await room.receive(day(-5), 'DESK', 3, 20);
    await room.leave(day(-4), 'DESK', 1);
    const back = (await room.leave(day(-4), 'DESK', 2)).id;
    await room.receive(day(-3), 'DESK', 1, 30);
    await room.good(room.press('erp_stock_movement', 'erp_reverse_movement', back, 'manager', { movement_date: day(-3) }));
    const order = await rework(1);
    await usedAndMade(order, day(-2));
    await room.run(IN_PARTS);
    expect(await expectedFor(order)).toBe(17.5);
    expect(await room.inStock('DESK')).toEqual([6, 105]);
  });

  /**
   * Of 10 at 10.00, 1, 2 and 1 are sold on one day: 6 of 60.00 are left. On the next day 2 are sold before 6 come in at 20.00, and leave at the 15.00 of that day: 10 of 150.00. Then the 2 of the first day come back at 20.00:
   * 12 of 170.00, and the order is expected to cost 14.17.
   */
  it('what was sold on one day is one row for the turns, but for a sale that was taken back, and never with another day', async () => {
    await room.receive(day(-6), 'DESK', 10, 10);
    await room.leave(day(-5), 'DESK', 1);
    const back = (await room.leave(day(-5), 'DESK', 2)).id;
    await room.leave(day(-5), 'DESK', 1);
    await room.leave(day(-4), 'DESK', 2);
    await room.receive(day(-4), 'DESK', 6, 20);
    await room.good(room.press('erp_stock_movement', 'erp_reverse_movement', back, 'manager', { movement_date: day(-3) }));
    const order = await rework(1);
    await usedAndMade(order, day(-2));
    await room.run();
    expect(await expectedFor(order)).toBe(14.17);
    expect(await room.inStock('DESK')).toEqual([12, 170]);
  });

  /**
   * 6 at 10.00, of which 1, 2 and 1 are sold on one day. With 5 at 20.00 they are 7 of 120.00, and when 3 more are sold 4 of 68.57: the order is expected to cost 17.14.
   * When the 2 come back, at 20.00, they are 6 of 88.57, and it is 14.76. If the 2 had left twice, it would be 15.00. The job reads the item by several queries, and the 2 may be back from any of them on: it is always one of these two, and the next turn knows them. Both when the turn reads the item anew and when it has what the turn before it read.
   */
  it.each(['a sale is taken back', 'a customer brings goods back'])('while %s, an order is expected to cost what is right before or after it', async (what) => {
    await room.receive(day(-6), 'DESK', 6, 10);
    const order = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 2, price: 30 }] });
    await room.leave(day(-5), 'DESK', 1);
    const by_delivery = what === 'a customer brings goods back';
    const sold = by_delivery ? await room.delivered({ with: 'NORTH', date: day(-5), lines: [{ for: order.lines[0], quantity: 2 }] }) : await room.leave(day(-5), 'DESK', 2);
    await room.leave(day(-5), 'DESK', 1);
    await room.receive(day(-4), 'DESK', 5, 20);
    await room.leave(day(-4), 'DESK', 3);
    await room.run();
    await usedAndMade(await rework(1), day(-2));
    const [made] = await room.rows('erp_stock_ledger', { reason: 'made' });
    const known = new Set((await room.rows('erp_stock_ledger')).map(({ id }) => id));
    if (by_delivery) await room.cameBack('sales', sold, { ...room.some(sold, 2), date: day(-3) });
    else await room.good(room.press('erp_stock_movement', 'erp_reverse_movement', sold.id, 'manager', { movement_date: day(-3) }));
    const [back, ...others] = (await room.rows('erp_stock_ledger')).filter(({ id }) => !known.has(id));
    expect([Number(back!.quantity), others.length]).toEqual([2, 0]);

    const api = room.stack.kernel.getService<any>('objectql').createContext({ isSystem: true, tenantId: back!.organization_id });
    /** What the order is expected to cost when what came back is there from that query of the stock ledger on, and after how many queries the turn was over. */
    const turn = async (from: number) => {
      let asked = 0;
      const object = (name: string) => {
        const real = api.object(name);
        if (name !== 'erp_stock_ledger') return real;
        const reads = (method: string) => (query: any = {}) => real[method](asked++ < from ? { ...query, where: { $and: [query.where ?? {}, { id: { $ne: back!.id } }] } } : query);
        return { find: reads('find'), findOne: reads('findOne'), count: reads('count'), aggregate: reads('aggregate') };
      };
      const { average } = await averageWithout({ api: { object }, timezone: 'UTC' } as unknown as Ctx, back!.item, { rows: new Set([made!.id]), costs: new Set() }, day(-5), T, { currency: 'USD', open: '' });
      return { cost: Math.round(Number(average!.amount) / (Number(average!.quantity) / Number(counted(1)))) / 100, asked };
    };
    const [BEFORE, AFTER] = [17.14, 14.76];
    const { cost, asked } = await turn(Infinity);
    expect(cost).toBe(BEFORE);
    const costs = new Set<number>();
    for (const last of [0, Infinity]) for (let from = 0; from <= asked; from++) {
      await turn(last);
      costs.add((await turn(from)).cost);
      expect((await turn(0)).cost).toBe(AFTER);
    }
    expect([...costs].sort()).toEqual([AFTER, BEFORE]);
  });

  /** 4 at 10.00, and two days later 4 at 30.00 of which 2 are sold at 20.00: 6 of 120.00. What was read for the last day alone does not do for both (#976). */
  it('a turn that begins on an earlier day than the one before it reads the days between', async () => {
    // In two, so that DESK has another number of rows than in the next test: in this process one run would go on with what the other read, and a job starts anew each time.
    for (let i = 0; i < 2; i++) await room.receive(day(-6), 'DESK', 2, 10);
    await room.receive(day(-4), 'DESK', 4, 30);
    await room.leave(day(-4), 'DESK', 2);
    await room.run();
    await usedAndMade(await rework(1), day(-2));
    const [made] = await room.rows('erp_stock_ledger', { reason: 'made' });
    const api = room.stack.kernel.getService<any>('objectql').createContext({ isSystem: true, tenantId: made!.organization_id });
    for (const from of [day(-2), day(-6)]) {
      const { average } = await averageWithout({ api, timezone: 'UTC' } as unknown as Ctx, made!.item, { rows: new Set([made!.id]), costs: new Set() }, from, T, { currency: 'USD', open: '' });
      expect([from, Number(average!.amount) / (Number(average!.quantity) / Number(counted(1)))]).toEqual([from, 2000]);
    }
  });

  /**
   * 6 at 10.00, of which 2 are sold, and 4 at 30.00 some days after: 8 of 160.00, 20.00 each. When the 2 come back before those, there are 10 of 180.00, 18.00 each. Then all 6 that were there are sold on the same day, and 4 of 120.00 are left, 30.00 each.
   * If the 6 were sold and the 2 had not come back, 2 more would have left than there were.
   */
  it('while a sale is taken back and what came back is sold again, an order is expected to cost what is right before, between or after', async () => {
    await room.receive(day(-6), 'DESK', 6, 10);
    const sold = await room.leave(day(-5), 'DESK', 2);
    await room.receive(day(-2), 'DESK', 4, 30);
    await room.run();
    await usedAndMade(await rework(1), day(-1));
    const [made] = await room.rows('erp_stock_ledger', { reason: 'made' });
    const known = new Set((await room.rows('erp_stock_ledger')).map(({ id }) => id));
    await room.good(room.press('erp_stock_movement', 'erp_reverse_movement', sold.id, 'manager', { movement_date: day(-4) }));
    await room.leave(day(-4), 'DESK', 6);
    const since = (await room.rows('erp_stock_ledger')).filter(({ id }) => !known.has(id)).map(({ id }) => id);
    expect(since).toHaveLength(2);

    const api = room.stack.kernel.getService<any>('objectql').createContext({ isSystem: true, tenantId: made!.organization_id });
    /** What the order is expected to cost when both are posted just before that query of the stock ledger. */
    const turn = async (from: number) => {
      let asked = 0;
      const post = async () => { for (const id of since) await room.write('erp_stock_ledger', { id, posted_at: new Date().toISOString() }); };
      if (!from) await post();
      const object = (name: string) => {
        const real = api.object(name);
        if (name !== 'erp_stock_ledger') return real;
        const reads = (method: string) => async (query: any = {}) => {
          if (asked === from) await post();
          return real[method](asked++ < from ? { ...query, where: { $and: [query.where ?? {}, { id: { $nin: since } }] } } : query);
        };
        return { find: reads('find'), findOne: reads('findOne'), count: reads('count'), aggregate: reads('aggregate') };
      };
      const { average } = await averageWithout({ api: { object }, timezone: 'UTC' } as unknown as Ctx, made!.item, { rows: new Set([made!.id]), costs: new Set() }, day(-5), T, { currency: 'USD', open: '' });
      return { cost: Math.round(Number(average!.amount) / (Number(average!.quantity) / Number(counted(1)))) / 100, asked };
    };
    const { cost, asked } = await turn(Infinity);
    expect(cost).toBe(20);
    const costs = new Set<number>();
    for (const last of [0, Infinity]) for (let from = 0; from <= asked; from++) {
      await turn(last);
      costs.add((await turn(from)).cost);
      expect((await turn(0)).cost).toBe(30);
    }
    expect([...costs].filter((some) => ![20, 18, 30].includes(some))).toEqual([]);
  });

  it('EX-04-151: rework that uses more than there was', async () => {
    await room.receive(day(-1), 'DESK', 2, 100);
    const order = await rework(3);
    const issues = [];
    for (const [out, back] of [[2, 2], [2, 1], [1, 0]]) {
      issues.push(await room.issued(order, [{ item: 'DESK', quantity: out }]));
      if (back) await room.did(order, 10, back);
    }
    await room.finished(order);
    const worth = (rows: string[]) => Promise.all(rows.map((id) => room.worth(id, T)));
    expect(await room.costOf(order)).toMatchObject({ material: 200, made_value: 200 });
    expect(await room.lost()).toEqual([['at_no_cost', 0, 'DESK', 1], ['at_no_cost', 0, 'DESK', 2], ['taken_off', 200, 'DESK', null]]);
    expect(await worth(issues)).toEqual([-200, 0, -200]); // the last with what is taken off
    expect(await room.inStock('DESK')).toEqual([0, 0]);
  });

  it('EX-04-151, in another case: the last is sold and not issued', async () => {
    await room.receive(day(-1), 'DESK', 2, 100);
    const order = await rework(3);
    for (const [out, back] of [[2, 2], [2, 1]]) {
      await room.issued(order, [{ item: 'DESK', quantity: out }]);
      await room.did(order, 10, back);
    }
    const sale = await room.moved({ type: 'issue', from: 'MAIN', lines: [{ item: 'DESK', quantity: 1 }], reason: 'scrap' });
    await room.run();
    await room.finished(order);
    expect(await room.worth(sale.id, T)).toBe(-200);
    expect(await room.lost()).toEqual([['at_no_cost', 0, 'DESK', 2]]);
    expect(await room.inStock('DESK')).toEqual([0, 0]);
  });

  it('EX-04-151, in a third case: released when a DESK cost more, and not finished', async () => {
    await room.receive(day(-3), 'DESK', 2, 150);
    const order = await rework(3);
    await room.run();
    await room.moved({ type: 'issue', from: 'MAIN', lines: [{ item: 'DESK', quantity: 2 }], reason: 'scrap', date: day(-2) });
    await room.receive(day(-1), 'DESK', 2, 100);
    const reports = [];
    for (const [out, back] of [[2, 2], [2, 1], [1, 0]]) {
      await room.issued(order, [{ item: 'DESK', quantity: out }]);
      if (back) reports.push(await room.did(order, 10, back));
    }
    await room.run();
    expect(await Promise.all(reports.map(async (id) => (await room.valued(id)).material))).toEqual([[300, 0], [150, 0]]);
    expect((await room.lost()).filter(([kind]) => kind === 'taken_off')).toEqual([['taken_off', 450, 'DESK', null]]);
    expect(await room.costOf(order)).toMatchObject({ in_progress: -250 });
  });

  it('EX-04-152: more rework than there was, and a sale', async () => {
    await room.receive(day(-1), 'DESK', 2, 100);
    await room.receive(T, 'DESK', 8, 100);
    const order = await rework(10);
    const issue = await room.issued(order, [{ item: 'DESK', quantity: 10 }]);
    await room.did(order, 10, 10);
    await room.finished(order);
    const sale = (await room.moved({ type: 'issue', from: 'MAIN', reason: 'sale', lines: [{ item: 'DESK', quantity: 5 }] })).id;
    await room.run();
    expect([await room.worth(issue, T), await room.worth(sale, T), await room.inStock('DESK')]).toEqual([-200, -500, [5, 500]]);
    expect(await room.costOf(order)).toMatchObject({ material: 200, made_value: 200 });
  });

  it('EX-04-153: bought and sent to rework on one day', async () => {
    const order = await rework(5);
    await room.receive(day(-1), 'DESK', 5, 100);
    const issue = await room.issued(order, [{ item: 'DESK', quantity: 5 }], { date: day(-1) });
    await room.did(order, 10, 5);
    await room.finished(order);
    expect([await room.worth(issue, T), await room.costOf(order), await room.inStock('DESK'), await room.lost()]).toMatchObject([-500, { material: 500, made_value: 500 }, [5, 500], []]);
  });

  it('EX-04-154: two orders in a circle', async () => {
    await room.receive(day(-1), 'DESK', 2, 100);
    const orders = [await rework(2), await rework(2)];
    for (const order of orders) {
      await room.issued(order, [{ item: 'DESK', quantity: 2 }]);
      await room.did(order, 10, 2);
    }
    for (const order of orders) await room.finished(order);
    expect((await Promise.all(orders.map(room.costOf))).map(({ material }) => material)).toEqual([200, 0]);
    expect(await room.inStock('DESK')).toEqual([2, 200]);
  });

  it('EX-04-154, in the other case: material that comes back', async () => {
    await room.receive(day(-1), 'DESK', 2, 100);
    const order = await rework(2);
    await room.issued(order, [{ item: 'DESK', quantity: 2 }]);
    await room.did(order, 10, 2);
    const again = await room.issued(order, [{ item: 'DESK', quantity: 2 }]);
    const back = await room.returned(order, [{ item: 'DESK', quantity: 1 }]);
    await room.finished(order);
    expect([await room.costOf(order), await room.worth(again, T), await room.worth(back, T), await room.inStock('DESK')]).toMatchObject([{ material: 200 }, -200, 200, [1, 200]]);
    expect(await room.lost()).toEqual([['at_no_cost', 0, 'DESK', 1]]);
  });

  it('EX-04-156: two orders met by one run', async () => {
    await room.receive(day(-1), 'BOARD', 20, 8);
    await room.run();
    const by_hand = (item: string, base_quantity: number) => ({ lines: [{ item, base_quantity, how_taken: 'by_hand' }], steps: [{ operation_number: 10, name: 'Make', reported: true }] });
    const b = await room.released('DESK', 2, by_hand('LEG', 5));
    const a = await room.released('LEG', 10, by_hand('BOARD', 1));
    await room.issued(a.id, [{ item: 'BOARD', quantity: 10 }]);
    const report = await room.did(a.id, 10, 10);
    expect(await room.valued(report)).toEqual({ material: [80, 0], work: [0, 0] });
    const expected = async (work_order: string) => Number((await room.rows('erp_work_order_cost', { work_order }))[0].expected_material);
    expect([await expected(a.id), await expected(b.id)]).toEqual([80, 80]);
  });

  it('a material whose last known cost is 0.00 misses a value only when nothing told it (rule 130; 78 of stage 3)', async () => {
    const missing = async (item: string) => {
      const { id } = await room.released('DESK', 2, { lines: [{ item, base_quantity: 1, how_taken: 'by_hand' }], steps: [{ operation_number: 10, name: 'Make', reported: true }] });
      await room.run();
      const [cost] = await room.rows('erp_work_order_cost', { work_order: id });
      return [Number(cost.expected_material), cost.cost_missing];
    };
    // The only receipt of BOARD was reversed. LEG came free of charge and is gone.
    const board = await room.receive(day(-3), 'BOARD', 10, 8);
    await room.run();
    await room.good(room.press('erp_stock_movement', 'erp_reverse_movement', board.id, 'manager', { movement_date: day(-2) }));
    await room.receive(day(-3), 'LEG', 10, 0);
    await room.leave(day(-2), 'LEG', 10);
    expect(await missing('BOARD')).toEqual([0, true]);
    expect(await missing('LEG')).toEqual([0, false]);
  });

  it('goods that had a value are now of a report that has none yet, down to the last piece', async () => {
    await room.receive(day(-3), 'DESK', 4, 100);
    const first = await room.issued(await rework(1), [{ item: 'DESK', quantity: 4 }], { date: T });
    await room.run();
    expect(await room.worth(first, T)).toBe(-400);
    // Posted later and dated before: these take the four, and the first issue takes four of the ten.
    const order = await rework(10);
    const report = await room.did(order, 10, 10, null, { report_date: day(-1) });
    const second = await room.issued(order, [{ item: 'DESK', quantity: 4 }], { date: day(-1) });
    await room.finished(order);
    await room.run();
    expect([await room.worth(second, day(-1)), await room.worth(report, T, 0), await room.worth(first, T)]).toEqual([-400, 400, -160]);
  });

  it('EX-04-159: released again, then reported, then the job', async () => {
    await room.receive(day(-1), 'LEG', 5, 0.39);
    const order = await room.released('DESK', 5, { lines: [{ item: 'LEG', base_quantity: 1, how_taken: 'by_hand' }], steps: [{ operation_number: 10, name: 'Make', reported: true }] });
    await room.run();
    const expected = async () => Number((await room.rows('erp_work_order_cost', { work_order: order.id }))[0].expected_material);
    expect(await expected()).toBe(1.95);
    for (const button of ['erp_reopen_work_order', 'erp_release_work_order']) expect(await room.press('erp_work_order', button, order.id, 'production')).toMatchObject({ ok: true });
    await room.receive(day(0), 'LEG', 5, 11.65);
    const report = await room.did(order.id, 10, 1);
    expect([await expected(), await room.valued(report)]).toEqual([30.1, { material: [6.02, 0], work: [0, 0] }]);
  });

  it('EX-04-162: reported before it has taken anything, and sold out', async () => {
    await room.receive(day(-1), 'DESK', 1, 100);
    await room.moved({ type: 'issue', from: 'MAIN', reason: 'own_use', date: day(-1), lines: [{ item: 'DESK', quantity: 1 }] });
    await room.receive(day(0), 'DESK', 2, 150);
    const by_hand = { lines: [{ item: 'DESK', base_quantity: 1, how_taken: 'by_hand' }], steps: [{ operation_number: 10, name: 'Make', reported: true }] };
    const order = await room.released('DESK', 2, by_hand);
    const report = await room.did(order.id, 10, 2);
    await room.good(room.press('erp_work_order', 'erp_free_materials', order.id, 'production'));
    await room.moved({ type: 'issue', from: 'MAIN', reason: 'own_use', date: day(0), lines: [{ item: 'DESK', quantity: 3 }] });
    await room.run();
    expect(Number((await room.rows('erp_work_order_cost', { work_order: order.id }))[0].expected_material)).toBe(300);
    expect(await room.valued(report)).toEqual({ material: [300, 0], work: [0, 0] });
  });

  it.each([['the 5 were valued before', true], ['all of it is met at once', false]])('EX-04-163: one order is finished, and another needs what it made: %s', async (_, valued) => {
    const by_hand = (item: string) => ({ lines: [{ item, base_quantity: 1, how_taken: 'by_hand' }], steps: [{ operation_number: 10, name: 'Make', reported: true }] });
    await room.receive(day(-1), 'LEG', 5, 20);
    const a = await room.released('DESK', 5, by_hand('LEG'));
    await room.run();
    const report = valued && (await room.did(a.id, 10, 5));
    await room.run();
    if (report) expect(await room.valued(report)).toEqual({ material: [100, 0], work: [0, 0] });
    await room.receive(day(-1), 'BOARD', 1, 100);
    await room.issued(a.id, [{ item: 'LEG', quantity: 5 }, { item: 'BOARD', quantity: 1 }]);
    if (!valued) await room.did(a.id, 10, 5);
    await room.good(room.press('erp_work_order', 'erp_finish_work_order', a.id, 'production', { finish_anyway: true }));
    const b = await room.released('TOP', 5, by_hand('DESK'));
    await room.run();
    expect(Number((await room.rows('erp_work_order_cost', { work_order: b.id }))[0].expected_material)).toBe(200);
  });

  it('rework that was posted before the first run is expected to cost what the desks cost that another order made', async () => {
    await room.receive(day(-3), 'BOARD', 20, 8);
    const by_hand = (item: string, base_quantity: number) => ({ lines: [{ item, base_quantity, how_taken: 'by_hand' }], steps: [{ operation_number: 10, name: 'Make', reported: true }] });
    const post = async (work_order: string, good_quantity: number, report_date = T) => {
      const { id } = await room.create('shopFloor', 'erp_production_report', { work_order, operation: (await room.operation(work_order, 10)).id, good_quantity, report_date });
      await room.good(room.press('erp_production_report', 'erp_post_production_report', id, 'shopFloor'));
      return id as string;
    };
    const a = await room.released('DESK', 4, by_hand('BOARD', 2));
    await room.issued(a.id, [{ item: 'BOARD', quantity: 8 }], { date: day(-1) });
    const made = await post(a.id, 4, day(-1));
    const b = await room.released('DESK', 1, by_hand('DESK', 1));
    await room.issued(b.id, [{ item: 'DESK', quantity: 1 }]);
    const again = await post(b.id, 1);
    await room.run();
    expect(await room.valued(made)).toEqual({ material: [64, 0], work: [0, 0] });
    expect(await room.valued(again)).toEqual({ material: [16, 0], work: [0, 0] });
    expect(await room.inStock('DESK')).toEqual([4, 64]);
    // Nothing is left to do.
    expect((await room.rows('erp_item_cost')).filter(({ orders_from }) => orders_from)).toEqual([]);
  });

  it('EX-04-158: issued and taken back on one day', async () => {
    const first = await room.receive(day(-1), 'DESK', 10, 10);
    await room.receive(day(-1), 'DESK', 10, 1);
    const order = await rework(5);
    const issue = await room.issued(order, [{ item: 'DESK', quantity: 5 }]);
    await room.run();
    await room.reverse(issue);
    await room.run();
    await room.did(order, 10, 5);
    expect(await room.press('erp_stock_movement', 'erp_reverse_movement', first.id, 'manager')).toMatchObject({ ok: true });
    await room.run();
    await room.finished(order);
    expect(await room.costOf(order)).toMatchObject({ material: 0, made_value: 0, in_progress: null });
    expect(await room.worth(issue, T)).toBe(-3.33);
    expect(await room.inStock('DESK')).toEqual([15, 10]);
    expect(await room.lost()).toEqual([]);
  });

  it('EX-04-150: a report reversed after the average has moved', async () => {
    await room.receive(day(-6), 'DESK', 5, 100);
    await room.receive(day(-6), 'BOARD', 10, 84);
    const order = (await room.released('DESK', 10, { lines: [{ item: 'BOARD', base_quantity: 1, how_taken: 'by_hand' }], steps: [{ operation_number: 10, name: 'Make', reported: true }] })).id;
    const report = await room.did(order, 10, 10, null, { report_date: day(-5) });
    expect(await room.valued(report)).toEqual({ material: [840, 0], work: [0, 0] });
    await room.receive(day(-4), 'DESK', 10, 130);
    await room.run();
    await room.undo(report, day(-2));
    expect(await room.worth(report, day(-3), 0)).toBe(840);
    expect(await room.worth(report, day(-2), 0)).toBe(1000);
    expect(await room.inStock('DESK')).toEqual([15, 1800]);
  });

  it('EX-04-155: the same desks go through the rework twice', async () => {
    await room.receive(day(-3), 'DESK', 2, 100);
    const order = await rework(4);
    await room.run();
    await room.issued(order, [{ item: 'DESK', quantity: 2 }], { date: day(-2) });
    const report = await room.did(order, 10, 2, null, { report_date: day(-2) });
    await room.issued(order, [{ item: 'DESK', quantity: 2 }], { date: day(-1) });
    await room.finished(order);
    for (let i = 0; i < 3; i++) await room.run();
    expect(await room.valued(report)).toEqual({ material: [200, 0], work: [0, 0] });
    expect([await room.costOf(order), await room.lost(), await room.inStock('DESK')]).toMatchObject([{ material: 400, made_value: 200 }, [['used_again', 200]], [0, 0]]);
  });

  /** Orders without a bill that make one of these items each of what is issued by hand. */
  const makes = async (product: string, item: string, quantity = 1) =>
    (await room.released(product, quantity, { lines: [{ item, base_quantity: 1, how_taken: 'by_hand' }], steps: [{ operation_number: 10, name: 'Make', reported: true }] })).id;

  it('EX-04-160: two orders that use each other\'s product', async () => {
    // Expected at nothing: neither has a cost yet.
    const [a, b] = [await makes('DESK', 'TOP'), await makes('TOP', 'DESK')];
    await room.run();
    const made = await room.did(a, 10, 1, null, { report_date: day(-3) });
    const top = await room.did(b, 10, 1, null, { report_date: day(-2) });
    await room.issued(a, [{ item: 'TOP', quantity: 1 }], { date: day(-2) });
    await room.issued(b, [{ item: 'DESK', quantity: 1 }], { date: day(-1) });
    await room.receive(day(-1), 'LEG', 1, 10);
    await room.issued(b, [{ item: 'LEG', quantity: 1 }], { date: day(-1) });
    for (const order of [a, b]) await room.finished(order);
    for (let i = 0; i < 3; i++) await room.run();
    expect([await room.valued(made), await room.valued(top)]).toEqual([{ material: [0, 0], work: [0, 0] }, { material: [0, 0], work: [0, 0] }]);
    expect([await room.costOf(a), await room.costOf(b), await room.lost()]).toMatchObject([{ material: 0 }, { material: 10 }, [['used_again', 10]]]);
  });

  /**
   * 10 TOP at 10.00, and 1 made of a BOARD at 10.00. Then one order makes TOP of LEG, one BOARD of TOP and one LEG of TOP, released in this order. The third used 1 TOP and made 1 LEG, and the first used that and made 1 TOP, on
   * one day: the TOP leaves at the 10.00 of the day before, and the LEG at nothing, because there was none (rule 133). So there are 11 TOP of 100.00, and the second, which comes after the whole circle, is expected to cost
   * 100.00 ÷ 11 = 9.09. Where it came before the third, it would be 110.00 ÷ 12 = 9.17.
   */
  it.each([[[]], [[ONE_TURN]], [[ONE_TURN, ONE_TURN]], [[NO_TURN]], [[NEVER_A_TURN]]] as const)('an order that needs something of a circle comes after all of it, also when the runs before were stopped: %j', async (stopped) => {
    await room.receive(day(-6), 'BOARD', 5, 10);
    await room.receive(day(-6), 'TOP', 10, 10);
    await usedAndMade(await makes('TOP', 'BOARD'), day(-5), ['BOARD']);
    for (let i = 0; i < 2; i++) {
      await room.run();
      later();
    }
    const [a, b, c] = [await makes('TOP', 'LEG'), await makes('BOARD', 'TOP'), await makes('LEG', 'TOP')];
    await usedAndMade(c, day(-3), ['TOP']);
    await usedAndMade(a, day(-3), ['LEG']);
    for (const order of [a, c]) await room.good(room.press('erp_work_order', 'erp_finish_work_order', order, 'production', { finish_anyway: true }));
    for (const job of stopped) {
      await room.run(job);
      later();
    }
    await room.run();
    expect([await expectedFor(b), await room.inStock('TOP')]).toEqual([9.09, [11, 100]]);
  });

  it('EX-04-161: the report of a circle is reversed the next day', async () => {
    await room.receive(day(-1), 'DESK', 4, 100);
    const order = await rework(2);
    await room.run();
    const first = await room.issued(order, [{ item: 'DESK', quantity: 4 }]);
    const report = await room.did(order, 10, 2);
    const second = await room.issued(order, [{ item: 'DESK', quantity: 2 }]);
    await room.run();
    const worth = async () => [await room.worth(first, day(0)), await room.worth(second, day(0)), await room.worth(report, day(0), 0)];
    // The 200.00 of the second issue are what was taken off.
    expect([await worth(), await room.lost()]).toEqual([[-400, -200, 200], [['at_no_cost', 0, 'DESK', 2], ['taken_off', 200, 'DESK', null]]]);
    tomorrow();
    await room.receive(day(0), 'DESK', 2, 60);
    await room.undo(report);
    expect([await worth(), await room.lost()]).toEqual([[-400, -200, 200], [['reversed', -80]]]);
    // Rule 73: the list of the day before keeps what it said.
    expect(await room.takenOff('DESK')).toEqual([[day(-1), 200], [day(0), -200]]);
    expect([await room.costOf(order), await room.inStock('DESK')]).toMatchObject([{ material: 600, made_value: 0 }, [0, 0]]);
  });

  it('of two orders that make each other\'s item one report is reversed days later, after the item has moved again (rule 133)', async () => {
    await room.receive(day(-9), 'DESK', 10, 10);
    await room.receive(day(-9), 'TOP', 10, 30);
    const [a, b] = [await makes('DESK', 'TOP', 4), await makes('TOP', 'DESK', 3)];
    await room.run();
    await room.issued(a, [{ item: 'TOP', quantity: 4 }], { date: day(-6) });
    await room.issued(b, [{ item: 'DESK', quantity: 3 }], { date: day(-6) });
    const desks = await room.did(a, 10, 4, null, { report_date: day(-6) });
    const tops = await room.did(b, 10, 3, null, { report_date: day(-6) });
    for (const date of [day(-5), day(-4), day(-3)]) for (const item of ['DESK', 'TOP']) {
      await room.receive(date, item, 2, 20);
      await room.moved({ type: 'issue', from: 'MAIN', reason: 'own_use', date, lines: [{ item, quantity: 1 }] });
    }
    await room.run();
    await room.undo(tops);
    await room.run();
    // There is no circle any more from day -6 on. The 4 desks cost 4 of 10 tops at 30, and the 3 desks that left on that day 3 ÷ 14 of 220.
    expect([await room.costOf(a), await room.costOf(b), await room.valued(desks)]).toMatchObject([{ material: 120, made_value: 120 }, { material: 47.14, made_value: 0, in_progress: 47.14 }, { material: [120, 0] }]);
    // The 3 tops were there until today, at the 30 of the others: 90 of 309.23 go with them.
    expect([await room.inStock('DESK'), await room.inStock('TOP')]).toEqual([[14, 242.29], [9, 219.23]]);
  });

  it('a document of another order that is posted later decides whether an order is settled, and its reversal does again (rule 131)', async () => {
    await room.receive(day(-6), 'LEG', 10, 10);
    await room.receive(day(-6), 'TOP', 1, 0);
    await room.run();
    const [a, b] = [await makes('DESK', 'LEG'), await makes('TOP', 'BOARD')];
    await room.run();
    const made = await room.did(a, 10, 1, null, { report_date: day(-5) });
    await room.did(b, 10, 1, null, { report_date: day(-5) });
    await room.issued(a, [{ item: 'LEG', quantity: 3 }], { date: day(-4) });
    await room.issued(a, [{ item: 'TOP', quantity: 1 }], { date: day(-3) });
    await room.finished(a);
    expect(await room.valued(made)).toEqual({ material: [10, 20], work: [0, 0] });
    expect(await room.lostOn(a)).toEqual([]);
    // Now the TOP that it used can have been made of the DESK that it made. A day later nothing is new for the order, and what it used costs the same: only the other order leads the job to it.
    const on = day(-4);
    tomorrow();
    await room.run();
    const issue = await room.issued(b, [{ item: 'DESK', quantity: 1 }], { date: on });
    await room.run();
    expect(await room.valued(made)).toEqual({ material: [10, 0], work: [0, 0] });
    expect(await room.lostOn(a)).toEqual([[T, 'used_again', 20]]); // on the day of its Finish
    tomorrow();
    expect(await room.press('erp_material_issue', 'erp_reverse_material_issue', issue, 'manager')).toMatchObject({ ok: true });
    await room.run();
    expect(await room.valued(made)).toEqual({ material: [10, 20], work: [0, 0] });
    expect(await room.lostOn(a)).toEqual([[T, 'used_again', 20], [day(0), 'used_again', -20]]);
  });

  it('an order that could not be written down when another order led the job to it is put right by the next run (rule 131)', async () => {
    await room.receive(day(-6), 'LEG', 10, 10);
    await room.receive(day(-6), 'TOP', 1, 0);
    await room.run();
    const [a, b] = [await makes('DESK', 'LEG'), await makes('TOP', 'BOARD')];
    await room.run();
    const made = await room.did(a, 10, 1, null, { report_date: day(-5) });
    await room.did(b, 10, 1, null, { report_date: day(-5) });
    await room.issued(a, [{ item: 'LEG', quantity: 3 }], { date: day(-4) });
    await room.issued(a, [{ item: 'TOP', quantity: 1 }], { date: day(-3) });
    await room.finished(a);
    const on = day(-4);
    tomorrow();
    await room.run();
    await room.issued(b, [{ item: 'DESK', quantity: 1 }], { date: on });
    // The run comes when the issue is no longer new for the next one.
    const later = () => vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 10 * 60_000 });
    later();
    const engine = room.stack.kernel.getService<any>('objectql');
    const insert = engine.insert;
    const broken = vi.spyOn(engine, 'insert').mockImplementation(function (this: unknown, ...given: any[]) {
      if (given[0] === 'erp_value_ledger' && [given[1]].flat().some(({ source_record }) => source_record === made)) throw new Error('the disk is full');
      return insert.apply(engine, given);
    });
    try {
      expect(await room.failing()).toContain('the disk is full');
    } finally {
      broken.mockRestore();
    }
    expect(await room.valued(made)).toEqual({ material: [10, 20], work: [0, 0] });
    later();
    await room.run();
    expect(await room.valued(made)).toEqual({ material: [10, 0], work: [0, 0] });
    expect(await room.lostOn(a)).toEqual([[T, 'used_again', 20]]);
  });

  it('two others made TOP of DESK, and the job comes to the earlier of them last: the order used what it had made all the same (rule 131)', async () => {
    await room.receive(day(-6), 'TOP', 5, 10);
    await room.receive(day(-6), 'DESK', 5, 100);
    const [c, a, b] = [await makes('TOP', 'DESK'), await makes('DESK', 'TOP'), await makes('TOP', 'DESK')];
    const post = async (work_order: string, report_date: string) => {
      const { id } = await room.create('shopFloor', 'erp_production_report', { work_order, operation: (await room.operation(work_order, 10)).id, good_quantity: 1, report_date });
      await room.good(room.press('erp_production_report', 'erp_post_production_report', id, 'shopFloor'));
      return id as string;
    };
    const made = await post(a, day(-5));
    await room.issued(b, [{ item: 'DESK', quantity: 1 }], { date: day(-4) });
    await post(b, day(-4));
    await room.issued(a, [{ item: 'TOP', quantity: 2 }], { date: day(-3) });
    await room.good(room.press('erp_work_order', 'erp_finish_work_order', a, 'production', { finish_anyway: true }));
    tomorrow();
    await room.issued(c, [{ item: 'DESK', quantity: 1 }], { date: day(0) });
    await post(c, day(0));
    await room.run();
    expect(await room.valued(made)).toEqual({ material: [32.5, 0], work: [0, 0] });
    // In its turn, before the report of `b`, it was settled at 2 × 10.00: a DESK then costs (500.00 + 20.00) ÷ 6, which `b` is expected to cost. So 2 TOP cost 2 × (50.00 + 86.67) ÷ 6 = 45.56.
    expect(await room.lostOn(a)).toEqual([[T, 'used_again', 13.06]]);
  });

  /** Null for one that the job has not worked out. */
  const expectedFor = async (work_order: string) => {
    const [cost] = await room.rows('erp_work_order_cost', { work_order });
    return cost?.expected_material == null ? null : Number(cost.expected_material);
  };

  it('an order that took its own reports into account is settled anew before the next one has its turn (rule 130)', async () => {
    await room.receive(day(-6), 'DESK', 10, 100);
    await room.receive(day(-1), 'DESK', 10, 40);
    const [first, next] = [await rework(1), await rework(1)];
    await room.issued(first, [{ item: 'DESK', quantity: 1 }], { date: day(-1) });
    const { id: made } = await room.create('shopFloor', 'erp_production_report', { work_order: first, operation: (await room.operation(first, 10)).id, good_quantity: 1, report_date: day(-1) });
    await room.good(room.press('erp_production_report', 'erp_post_production_report', made, 'shopFloor'));
    await room.good(room.press('erp_work_order', 'erp_finish_work_order', first, 'production', { finish_anyway: true }));
    await room.run();
    // Without its own report the DESK left at the average of the day, 1,400.00 ÷ 20. With it the order took a DESK round, which leaves at the 100.00 of the day before (rule 133), and the Finish adds the 30.00.
    expect(await room.valued(made)).toEqual({ material: [70, 30], work: [0, 0] });
    // So 20 DESK are worth 1,400.00 when the next one is worked out, and not 1,370.00.
    expect(await expectedFor(next)).toBe(70);
  });

  it('a material of a circle whose last known cost nothing told misses a value while a report has none yet (rule 130; 78 of stage 3)', async () => {
    const top = await room.receive(day(-6), 'TOP', 5, 10);
    await room.receive(day(-6), 'DESK', 5, 100);
    await room.good(room.press('erp_stock_movement', 'erp_reverse_movement', top.id, 'manager', { movement_date: day(-5) }));
    const [a, b] = [await makes('DESK', 'TOP'), await makes('TOP', 'DESK')];
    const post = async (work_order: string, report_date: string) => {
      const { id } = await room.create('shopFloor', 'erp_production_report', { work_order, operation: (await room.operation(work_order, 10)).id, good_quantity: 1, report_date });
      await room.good(room.press('erp_production_report', 'erp_post_production_report', id, 'shopFloor'));
    };
    await post(a, day(-4));
    await room.issued(b, [{ item: 'DESK', quantity: 1 }], { date: day(-3) });
    await post(b, day(-3));
    await room.issued(a, [{ item: 'TOP', quantity: 1 }], { date: day(-2) });
    await room.run();
    const expected = async (work_order: string) => (await room.rows('erp_work_order_cost', { work_order })).map((cost) => [Number(cost.expected_material), cost.cost_missing]);
    // The first has its turn while no TOP has been made yet: the only ones that came went back.
    expect(await expected(a)).toEqual([[0, true]]);
    // A DESK of nothing beside the five: 500.00 ÷ 6.
    expect(await expected(b)).toEqual([[83.33, false]]);
  });

  it.each([['on that day', -4, 0, 10], ['on the next day', -5, 0, 10], ['on the next day, beside 3 at 40.00', -5, 3, 32.5]])('a part that goes back to the supplier %s is of what had come, and not of a report that has no value yet (rule 130)', async (_when, came, others, material) => {
    await room.receive(day(-6), 'DESK', 5, 100);
    const [a, b] = [await makes('DESK', 'TOP'), await makes('TOP', 'DESK', 2)];
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'TOP', quantity: 2, price: 10 }] });
    const receipt = await room.received({ with: 'MILL', date: day(came), lines: [{ for: order.lines[0], quantity: 2 }] });
    if (others) await room.receive(day(-4), 'TOP', others, 40);
    const post = async (work_order: string, good_quantity: number, report_date: string) => {
      const { id } = await room.create('shopFloor', 'erp_production_report', { work_order, operation: (await room.operation(work_order, 10)).id, good_quantity, report_date });
      await room.good(room.press('erp_production_report', 'erp_post_production_report', id, 'shopFloor'));
    };
    await room.issued(b, [{ item: 'DESK', quantity: 2 }], { date: day(-4) });
    await post(b, 2, day(-4));
    await room.issued(a, [{ item: 'TOP', quantity: 2 + others }], { date: day(-4) });
    await room.cameBack('purchase', receipt, { ...room.some(receipt, 1, false), date: day(-4) });
    await room.run();
    // Without what `b` reported 1 went back at its 10.00, and `a` used what was left: nothing is without a cost.
    expect((await room.rows('erp_work_order_cost', { work_order: a })).map((cost) => [Number(cost.expected_material), cost.cost_missing])).toEqual([[material, false]]);
  });

  it.each([[false], [true]])('an order that takes its own product, and more of it than others had made, is expected to cost what theirs does (rule 130), a run between: %s', async (between) => {
    await room.receive(T, 'DESK', 5, 2);
    await room.receive(T, 'LEG', 4, 50);
    const post = async (work_order: string, good_quantity: number) => {
      const { id } = await room.create('shopFloor', 'erp_production_report', { work_order, operation: (await room.operation(work_order, 10)).id, good_quantity, report_date: T });
      await room.good(room.press('erp_production_report', 'erp_post_production_report', id, 'shopFloor'));
      return id as string;
    };
    const wrong = await post(await makes('DESK', 'LEG', 4), 4);
    if (between) await room.run();
    const order = await rework(6);
    await post(order, 6);
    await room.issued(order, [{ item: 'DESK', quantity: 7 }]);
    await room.good(room.press('erp_production_report', 'erp_reverse_production_report', wrong, 'production', { report_date: T }));
    await room.run();
    // Without its own report 5 DESK of 10.00 are there. The other 2 that it took change no average.
    expect(await expectedFor(order)).toBe(12);
  });

  describe('what a Finish settles knows nothing of a report that has not had its turn, also when such orders were seen before (rule 130)', () => {
    const post = async (work_order: string, report_date: string) => {
      const { id } = await room.create('shopFloor', 'erp_production_report', { work_order, operation: (await room.operation(work_order, 10)).id, good_quantity: 1, report_date });
      await room.good(room.press('erp_production_report', 'erp_post_production_report', id, 'shopFloor'));
      return id as string;
    };
    const finish = (work_order: string) => room.good(room.press('erp_work_order', 'erp_finish_work_order', work_order, 'production', { finish_anyway: true }));
    const uses = (work_order: string, item: string, quantity: number, date: string) => room.issued(work_order, [{ item, quantity }], { date });
    beforeEach(async () => {
      await room.receive(day(-6), 'TOP', 5, 10);
      await room.receive(day(-6), 'DESK', 1, 100);
      // TOP was made of DESK once, and both are undone on their own day: the job remembers it, and nothing of it is left.
      const once = await makes('TOP', 'DESK');
      const [issue, report] = [await uses(once, 'DESK', 1, T), await post(once, T)];
      await room.run();
      await room.undo(report);
      expect(await room.press('erp_material_issue', 'erp_reverse_material_issue', issue, 'manager')).toMatchObject({ ok: true });
      await room.run();
    });
    // The turn of the first: it used 2 TOP at 10.00, and no TOP was made of its DESK yet. So its DESK is worth 20.00, and a DESK costs (100.00 + 20.00) ÷ 2. That is what the next one is expected to cost.
    // Then TOP was: 2 TOP of (50.00 + 60.00) ÷ 6 each cost 36.67, and its DESK is worth the 10.00 that were expected.
    const end = async (first: string, made: string) => {
      expect(await room.valued(made)).toEqual({ material: [10, 0], work: [0, 0] });
      expect(await room.lostOn(first)).toEqual([[T, 'used_again', 26.67]]);
      expect(await room.inStock('DESK')).toEqual([1, 55]);
      expect(await room.inStock('TOP')).toEqual([4, 73.33]);
    };

    it('met by one run', async () => {
      const [a, b] = [await makes('DESK', 'TOP'), await makes('TOP', 'DESK')];
      const made = await post(a, day(-5));
      await uses(b, 'DESK', 1, day(-4));
      await post(b, day(-4));
      await uses(a, 'TOP', 2, day(-3));
      await finish(a);
      await room.run();
      expect(await expectedFor(b)).toBe(60);
      await end(a, made);
    });

    it('when a run before had settled the first', async () => {
      const a = await makes('DESK', 'TOP');
      const made = await post(a, day(-5));
      await uses(a, 'TOP', 2, day(-3));
      await finish(a);
      await room.run();
      expect(await room.valued(made)).toEqual({ material: [10, 10], work: [0, 0] });
      const b = await makes('TOP', 'DESK');
      await uses(b, 'DESK', 1, day(-4));
      await post(b, day(-4));
      await room.run();
      expect(await expectedFor(b)).toBe(60);
      await end(a, made);
    });

    // When the third has its turn, all reports of those before it are met: the first used what it had made, its DESK is worth 10.00 again, and a DESK costs 55.00.
    it('and is settled anew before the third has its turn', async () => {
      const [a, b, c] = [await makes('DESK', 'TOP'), await makes('TOP', 'DESK'), await makes('TOP', 'DESK')];
      const made = await post(a, day(-5));
      await uses(b, 'DESK', 1, day(-4));
      await post(b, day(-4));
      await uses(a, 'TOP', 2, day(-3));
      await finish(a);
      await room.run();
      expect([await expectedFor(b), await expectedFor(c)]).toEqual([60, 55]);
      await end(a, made);
      await room.run();
      expect(await expectedFor(c)).toBe(55);
      await end(a, made);
    });

    // What the first used costs 10.00 before and after: 12 DESK of 120.00 make the TOP of the second worth that too. Only the report itself leads the job to the first again, also while that of the third is not met yet, and then 12 DESK are worth 110.00.
    it('and is settled anew before the third has its turn, also when what it used costs the same', async () => {
      await room.receive(day(-6), 'DESK', 10, 0);
      const [a, b, c] = [await makes('DESK', 'TOP'), await makes('TOP', 'DESK'), await makes('TOP', 'DESK')];
      const made = await post(a, day(-5));
      await uses(b, 'DESK', 1, day(-4));
      await post(b, day(-4));
      await uses(a, 'TOP', 2, day(-3));
      await finish(a);
      await post(c, day(-2));
      await room.run();
      expect([await expectedFor(b), await expectedFor(c)]).toEqual([10, 9.17]);
      expect(await room.valued(made)).toEqual({ material: [10, 0], work: [0, 0] });
      expect(await room.lostOn(a)).toEqual([[T, 'used_again', 10]]);
      expect(await room.inStock('TOP')).toEqual([5, 49.17]);
    });

    describe('when something fails in the middle of the turns, the circle waits for the next run', () => {
      // What was ever made of what decides which orders wait, and the tests before this one made much.
      beforeEach(() => room.forgetMadeFrom());
      const later = () => vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 10 * 60_000 });
      /** Runs the job, which fails where it takes the row of such an order or item. `before`: what it has taken in this run. Answers what it took after the last failure. */
      const failingAt = async (fails: (taken: string, before: string[]) => boolean) => {
        const engine = room.stack.kernel.getService<any>('objectql');
        const update = engine.update;
        const before: string[] = [];
        let failed = 0;
        const spy = vi.spyOn(engine, 'update').mockImplementation(async (...given: any[]) => {
          const [object, { work_order, item }] = given;
          // To take a row, the job writes only what it is of.
          const taken = Object.keys(given[1]).length === 1 && (object === 'erp_work_order_cost' ? work_order : object === 'erp_item_cost' && item);
          if (taken && fails(taken, before)) {
            failed = before.length;
            throw new Error('the disk is full');
          }
          if (taken) before.push(taken);
          return update.apply(engine, given);
        });
        try {
          expect(await room.failing()).toContain('the disk is full');
        } finally {
          spy.mockRestore();
        }
        return before.slice(failed);
      };
      const three = async () => {
        const [a, b, c] = [await makes('DESK', 'TOP'), await makes('TOP', 'DESK'), await makes('TOP', 'DESK')];
        const made = await post(a, day(-5));
        await uses(b, 'DESK', 1, day(-4));
        const other = await post(b, day(-4));
        await uses(a, 'TOP', 2, day(-3));
        await finish(a);
        return { a, b, c, made, other };
      };
      const worked = async (work_order: string) => (await room.rows('erp_work_order_cost', { work_order })).filter(({ looked_at }) => looked_at).length;

      const places: [string, (order: { a: string; b: string }, desk: string) => (taken: string, before: string[]) => boolean][] = [
        ['an order in its own turn', ({ b }) => (taken) => taken === b],
        ['the first, when it is settled anew after the turn of the second', ({ a, b }) => (taken, before) => taken === a && before.includes(b)],
        ['the DESK, right after the turn of the second', ({ b }, desk) => (taken, before) => taken === desk && before.includes(b)], // when TOP comes after it, that would lead the job to the first again
        ['the DESK, before the turn of the third', ({ a, b }, desk) => (taken, before) => taken === desk && before.includes(b) && before.lastIndexOf(a) > before.indexOf(b)],
      ];
      it.each(places)('%s', async (_, where) => {
        const { a, b, c, made, other } = await three();
        const after = await failingAt(where({ a, b }, room.idOf('DESK')));
        expect(after.filter((taken) => [a, b, c].includes(taken))).toEqual([]);
        expect(await worked(c)).toBe(0); // it had no turn
        for (let i = 0; i < 2; i++) {
          later();
          await room.run();
          expect([await expectedFor(b), await expectedFor(c)]).toEqual([60, 55]);
          expect(await room.valued(other)).toEqual({ material: [60, 0], work: [0, 0] });
          await end(a, made);
        }
      });

      // SCREW is made of the TOP of the circle, and BOARD of that SCREW. A TOP costs 73.33 ÷ 4.
      it.each(places)('and so do the orders above it that use what it makes: %s', async (_, where) => {
        const { a, b, c, made } = await three();
        const [screw, board] = [await makes('SCREW', 'TOP'), await makes('BOARD', 'SCREW')];
        await uses(screw, 'TOP', 1, day(-2));
        const screws = await post(screw, day(-2));
        await failingAt(where({ a, b }, room.idOf('DESK')));
        expect([await worked(screw), await worked(board)]).toEqual([0, 0]);
        for (let i = 0; i < 2; i++) {
          later();
          await room.run();
          expect([await expectedFor(b), await expectedFor(c), await expectedFor(screw), await expectedFor(board)]).toEqual([60, 55, 18.33, 18.33]);
          expect(await room.valued(screws)).toEqual({ material: [18.33, 0], work: [0, 0] });
          expect(await room.valued(made)).toEqual({ material: [10, 0], work: [0, 0] });
          expect(await room.inStock('TOP')).toEqual([3, 55]);
        }
      });

      // BOARD is made of LEG at 10.00, and SCREW of a BOARD: (4.00 + 10.00) ÷ 2.
      it.each<[string, (order: string, leg: string) => (taken: string) => boolean]>([
        ['an order fails in the whole run', (order) => (taken) => taken === order],
        ['an order fails once', (order) => {
          let times = 0;
          return (taken) => taken === order && ++times <= 2; // with others, and by itself
        }],
        ['a material is not valued', (_, leg) => (taken) => taken === leg],
      ])('and without a circle what is made of its product waits too: %s', async (_, where) => {
        await room.receive(day(-6), 'LEG', 5, 10);
        await room.receive(day(-6), 'BOARD', 1, 4);
        const [board, screw] = [await makes('BOARD', 'LEG'), await makes('SCREW', 'BOARD')];
        await uses(board, 'LEG', 1, day(-4));
        await post(board, day(-4));
        await uses(screw, 'BOARD', 1, day(-3));
        const screws = await post(screw, day(-3));
        await failingAt(where(board, room.idOf('LEG')));
        for (let i = 0; i < 2; i++) {
          later();
          await room.run();
          expect([await expectedFor(board), await expectedFor(screw)]).toEqual([10, 7]);
          expect(await room.valued(screws)).toEqual({ material: [7, 0], work: [0, 0] });
        }
      });

      it('and another circle has its turns in the same run', async () => {
        const { b, c } = await three();
        // The same story with BOARD for TOP and SCREW for DESK.
        await room.receive(day(-6), 'BOARD', 5, 10);
        await room.receive(day(-6), 'SCREW', 1, 100);
        const [first, second, third] = [await makes('SCREW', 'BOARD'), await makes('BOARD', 'SCREW'), await makes('BOARD', 'SCREW')];
        await post(first, day(-5));
        await uses(second, 'SCREW', 1, day(-4));
        await post(second, day(-4));
        await uses(first, 'BOARD', 2, day(-3));
        await finish(first);
        await failingAt((taken) => taken === b);
        expect([await worked(b), await worked(c)]).toEqual([0, 0]);
        expect([await expectedFor(second), await expectedFor(third)]).toEqual([60, 55]);
        expect([await room.inStock('SCREW'), await room.inStock('BOARD')]).toEqual([[1, 55], [4, 73.33]]);
        later();
        await room.run();
        expect([await expectedFor(b), await expectedFor(c)]).toEqual([60, 55]);
      });

      it('and an order that fails every time keeps nothing from the job but what rests on it', async () => {
        const { a, b, c, made } = await three();
        // SCREW is made of BOARD, and BOARD of LEG: the one on the level of the circle, the other above it.
        await room.receive(day(-6), 'LEG', 5, 10);
        const [board, screw] = [await makes('BOARD', 'LEG'), await makes('SCREW', 'BOARD')];
        const [boards, screws] = [await post(board, day(-3)), await post(screw, day(-2))];
        await uses(board, 'LEG', 2, day(-4));
        await uses(screw, 'BOARD', 1, day(-3));
        for (const order of [board, screw]) await finish(order);
        for (let i = 0; i < 2; i++) {
          await failingAt((taken) => taken === b);
          expect([await worked(b), await worked(c)]).toEqual([0, 0]);
          // 5 TOP less the 2 that the first used: the report of the order that fails has made nothing yet.
          expect((await room.inStock('TOP'))[1]).toBe(30);
          // 2 LEG at 10.00 are expected to cost 10.00 and the Finish adds the other 10.00; the SCREW is made of that BOARD.
          expect(await room.valued(boards)).toEqual({ material: [10, 10], work: [0, 0] });
          expect((await room.costOf(screw)).material).toBe(20);
          expect((await room.valued(screws)).material.reduce((sum, amount) => sum + amount)).toBe(20);
          later();
        }
        await room.run();
        expect([await expectedFor(b), await expectedFor(c)]).toEqual([60, 55]);
        await end(a, made);
      });
    });

    // The last one was made of LEG and used a DESK all the same. Its report is not met yet when the one before it has its turn.
    it('when the other needs nothing of the circle and used some', async () => {
      const [a, next, b] = [await makes('DESK', 'TOP'), await makes('TOP', 'DESK'), await makes('TOP', 'LEG')];
      await post(a, day(-5));
      await uses(b, 'DESK', 1, day(-4));
      await post(b, day(-4));
      await uses(a, 'TOP', 2, day(-3));
      await finish(a);
      await finish(b);
      await room.run();
      expect(await expectedFor(next)).toBe(60);
    });
  });

  it.each(['works', 'fails', 'stops'])('an order that was judged before all reports were met is judged once more, also when the run %s before that (rule 131)', async (how) => {
    const post = async (work_order: string, report_date: string) => {
      const { id } = await room.create('shopFloor', 'erp_production_report', { work_order, operation: (await room.operation(work_order, 10)).id, good_quantity: 1, report_date });
      await room.good(room.press('erp_production_report', 'erp_post_production_report', id, 'shopFloor'));
      return id as string;
    };
    const later = () => vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 10 * 60_000 });
    await room.receive(day(-6), 'TOP', 5, 10);
    await room.receive(day(-6), 'DESK', 1, 0);
    // The job remembers that TOP was made of DESK once.
    const once = await makes('TOP', 'DESK');
    const [issue, report] = [await room.issued(once, [{ item: 'DESK', quantity: 1 }], { date: T }), await post(once, T)];
    await room.run();
    await room.undo(report);
    expect(await room.press('erp_material_issue', 'erp_reverse_material_issue', issue, 'manager')).toMatchObject({ ok: true });
    // What the first uses has its value before it reports, and keeps it: a TOP costs 10.00 all the time.
    const a = await makes('DESK', 'TOP');
    await room.issued(a, [{ item: 'TOP', quantity: 2 }], { date: day(-3) });
    await room.run();
    later();
    await room.run();
    const made = await post(a, day(-5));
    const b = await makes('TOP', 'DESK');
    await room.issued(b, [{ item: 'DESK', quantity: 1 }], { date: day(-4) });
    const other = await post(b, day(-4));
    await room.good(room.press('erp_work_order', 'erp_finish_work_order', a, 'production', { finish_anyway: true }));
    later();
    const engine = room.stack.kernel.getService<any>('objectql');
    let [met, gone] = [false, false];
    const spies = ['insert', 'update', 'find'].map((name) => {
      const real = engine[name];
      return vi.spyOn(engine, name).mockImplementation(async (...given: any[]) => {
        const values = (of: string) => name === 'insert' && given[0] === 'erp_value_ledger' && [given[1]].flat().some(({ source_record, kind }) => source_record === of && kind === 'material');
        if (gone) throw new Error('the server is gone');
        if (how === 'fails' && met && values(made)) throw new Error('the disk is full');
        met ||= values(other);
        const answer = await real.apply(engine, given);
        // The other has had its turn, and the job has written down that it looked at it.
        gone = how === 'stops' && met && name === 'update' && given[0] === 'erp_work_order_cost' && 'looked_at' in given[1];
        return answer;
      });
    });
    try {
      const failed = await room.failing();
      if (how === 'works') expect(failed).toBeUndefined();
      else expect(failed).toContain(how === 'fails' ? 'the disk is full' : 'the server is gone');
    } finally {
      gone = false;
      for (const spy of spies) spy.mockRestore();
    }
    if (how !== 'works') {
      expect(await room.valued(made)).toEqual({ material: [10, 10], work: [0, 0] });
      later();
      await room.run();
    }
    expect(await room.valued(made)).toEqual({ material: [10, 0], work: [0, 0] });
    expect(await room.lostOn(a)).toEqual([[day(0), 'used_again', 10]]);
  });

  it.each(['is released and takes material', 'is changed and released again'])('an order that %s while the job is at work is expected to cost what its materials are worth after that run (rules 130 and 133)', async (how) => {
    const later = () => vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 10 * 60_000 });
    await room.forgetMadeFrom();
    await room.receive(day(-6), 'LEG', 5, 10);
    const board = await makes('BOARD', 'LEG');
    await room.issued(board, [{ item: 'LEG', quantity: 1 }], { date: day(-3) });
    const { id } = await room.create('shopFloor', 'erp_production_report', { work_order: board, operation: (await room.operation(board, 10)).id, good_quantity: 1, report_date: day(-3) });
    await room.good(room.press('erp_production_report', 'erp_post_production_report', id, 'shopFloor'));
    await room.good(room.press('erp_work_order', 'erp_finish_work_order', board, 'production', { finish_anyway: true }));
    for (let i = 0; i < 3; i++) {
      await room.run();
      later();
    }
    await room.receive(day(-5), 'LEG', 5, 30); // a LEG costs 20.00 from the first day on, and so does the BOARD
    const both = { lines: ['BOARD', 'LEG'].map((item) => ({ item, base_quantity: 1, how_taken: 'by_hand' })), steps: [{ operation_number: 10, name: 'Make', reported: true }] };
    let order = how.startsWith('is changed') ? await makes('SCREW', 'LEG') : '';
    const engine = room.stack.kernel.getService<any>('objectql');
    const { find } = engine;
    let begun = false;
    const spy = vi.spyOn(engine, 'find').mockImplementation(async (...given: any[]) => {
      const answer = await find.apply(engine, given);
      // The run has read which orders are new, and values nothing yet.
      if (!begun && given[0] === 'erp_item_cost' && given[1]?.where && 'orders_from' in given[1].where) {
        begun = true;
        if (order) {
          await room.good(room.press('erp_work_order', 'erp_reopen_work_order', order, 'production'));
          await room.create('production', 'erp_work_order_material', { work_order: order, item: room.idOf('BOARD'), base_quantity: 1, how_taken: 'by_hand' });
          await room.good(room.press('erp_work_order', 'erp_release_work_order', order, 'production'));
        } else order = (await room.released('SCREW', 1, both)).id;
        await room.issued(order, [{ item: 'LEG', quantity: 1 }], { date: day(-1) });
      }
      return answer;
    });
    try {
      await room.run();
    } finally {
      spy.mockRestore();
    }
    expect(begun).toBe(true);
    for (let i = 0; i < 2; i++) {
      expect(await expectedFor(order)).toBe(40);
      later();
      await room.run();
    }
    expect(Math.max(...(await room.rows('erp_work_order_cost', { item: room.idOf('SCREW') })).map(({ making_level }) => making_level))).toBe(2);
  });

  it('a product with more orders than the platform takes in one write gets its higher level with all of them (rule 133)', async () => {
    const posted = async (product: string, item: string, date: string) => {
      const order = await makes(product, item);
      await room.issued(order, [{ item, quantity: 1 }], { date });
      const { id } = await room.create('shopFloor', 'erp_production_report', { work_order: order, operation: (await room.operation(order, 10)).id, good_quantity: 1, report_date: date });
      await room.good(room.press('erp_production_report', 'erp_post_production_report', id, 'shopFloor'));
      return order;
    };
    await room.forgetMadeFrom();
    await room.receive(day(-6), 'LEG', 5, 10);
    await room.receive(day(-6), 'BOARD', 1, 10);
    const old = await posted('SCREW', 'BOARD', day(-3));
    await room.run();
    // As if there were 10,001 orders more. Only their rows matter here, and one by one they would take minutes.
    const { knex } = room.stack.kernel.getService<any>('objectql').getDriverForObject('erp_work_order_cost');
    const { id: _, ...row } = await knex('erp_work_order_cost').where({ work_order: old }).first();
    const more = () => knex('erp_work_order_cost').where('work_order', 'like', 'more-%');
    try {
      for (let i = 0; i < 10_001; i += 20)
        await knex('erp_work_order_cost').insert(Array.from({ length: Math.min(20, 10_001 - i) }, (_, n) => ({ ...row, id: `more-${i + n}`, work_order: `more-${i + n}`, making_level: 1 })));
      await posted('BOARD', 'LEG', day(-2));
      await room.run();
      expect(await more().select('making_level').count('* as n').groupBy('making_level')).toEqual([{ making_level: 2, n: 10_001 }]);
    } finally {
      await more().delete();
    }
  }, 180_000);

  it.each(['goes on', 'stops there', 'stops after the first order'])('an order that has nothing new comes before a new one above it, also when what it used is made in more steps by now and the run that wrote that %s (rules 130 and 133)', async (how) => {
    const later = () => vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 10 * 60_000 });
    const posted = async (product: string, item: string, date: string) => {
      const order = await makes(product, item);
      await room.issued(order, [{ item, quantity: 1 }], { date });
      const { id } = await room.create('shopFloor', 'erp_production_report', { work_order: order, operation: (await room.operation(order, 10)).id, good_quantity: 1, report_date: date });
      await room.good(room.press('erp_production_report', 'erp_post_production_report', id, 'shopFloor'));
      await room.good(room.press('erp_work_order', 'erp_finish_work_order', order, 'production', { finish_anyway: true }));
      return order;
    };
    /** Twice, so that nothing is new any more. */
    const quiet = async () => {
      for (let i = 0; i < 2; i++) {
        await room.run();
        later();
      }
    };
    await room.forgetMadeFrom();
    await room.receive(day(-6), 'LEG', 5, 10);
    await room.receive(day(-6), 'BOARD', 1, 10);
    const between = await posted('SCREW', 'BOARD', day(-3));
    await quiet();
    await posted('BOARD', 'LEG', day(-4)); // a BOARD costs 10.00 before and after, so nothing leads the job to the order above
    await quiet();
    await posted('TOP', 'LEG', day(-2));
    await quiet();
    await posted('BOARD', 'TOP', day(-1)); // two steps now
    if (how === 'stops after the first order') later(); // so that this order is not new for the next run
    if (how !== 'goes on') {
      const engine = room.stack.kernel.getService<any>('objectql');
      let gone = false;
      const spies = ['find', 'insert', 'update'].map((name) => {
        const real = engine[name];
        return vi.spyOn(engine, name).mockImplementation(async (...given: any[]) => {
          if (gone && given[0].startsWith('erp_')) throw new Error('the server is gone'); // that the run failed can be written down
          const written = name === 'update' && given[0] === 'erp_work_order_cost' && (how === 'stops there' ? Object.keys(given[1]).join() === 'making_level' && given[1].making_level === 3 : Object.keys(given[1]).join() === 'looked_at');
          const answer = await real.apply(engine, given);
          gone ||= written;
          return answer;
        });
      });
      try {
        expect(await room.failing()).toContain('the server is gone');
      } finally {
        gone = false;
        for (const spy of spies) spy.mockRestore();
      }
    }
    await quiet();
    const level = async (item: string) => Math.max(...(await room.rows('erp_work_order_cost', { item: room.idOf(item) })).map(({ making_level }) => making_level));
    expect([await level('TOP'), await level('BOARD'), await level('SCREW')]).toEqual([1, 2, 3]);
    await room.receive(day(-5), 'LEG', 5, 30);
    const above = await makes('DESK', 'SCREW');
    await room.run();
    // A LEG costs 20.00, the BOARD made of it too, and with the one at 10.00 a BOARD costs 15.00.
    expect((await room.costOf(between)).material).toBe(15);
    expect(await room.inStock('SCREW')).toEqual([1, 15]);
    expect(await expectedFor(above)).toBe(15);
  });

  it('what a material costs on a day on which nothing moves is what is there at what it is worth (rule 130)', async () => {
    await room.receive(day(-2), 'LEG', 3, 0.3333);
    await room.moved({ type: 'issue', from: 'MAIN', reason: 'own_use', date: day(-1), lines: [{ item: 'LEG', quantity: 1 }] });
    await room.run();
    expect(await room.inStock('LEG')).toEqual([2, 0.67]);
    const { id } = await room.released('DESK', 300, { lines: [{ item: 'LEG', base_quantity: 1, how_taken: 'by_hand' }], steps: [{ operation_number: 10, name: 'Make', reported: true, minutes: 1 }] });
    await room.run();
    expect(await expectedFor(id)).toBe(100.5); // 0.67 / 2 × 300, and not 1.00 / 3 × 300 as on the day before
  });

  it('a report that is reversed counts no more for what its order is expected to cost when it is released again (rule 130)', async () => {
    await room.receive(day(-1), 'TOP', 2, 10);
    const { id } = await room.released('TOP', 2, { lines: [{ item: 'TOP', base_quantity: 1, how_taken: 'by_hand' }], steps: [{ operation_number: 10, name: 'Sand', reported: true, minutes: 0 }] });
    const report = await room.did(id, 10, 2, 0);
    expect((await room.valued(report)).material).toEqual([20, 0]);
    await room.receive(T, 'TOP', 2, 40);
    for (const action of ['erp_reopen_work_order', 'erp_release_work_order']) await room.good(room.press('erp_work_order', action, id, 'production'));
    await room.undo(report);
    expect(await expectedFor(id)).toBe(50); // 4 pieces are worth 100.00
  });

  it('a report that a Finish settled is reversed with an earlier date: nothing of what the Finish had added stays', async () => {
    await room.receive(day(-3), 'LEG', 10, 10);
    const order = await makes('DESK', 'LEG');
    await room.run();
    const report = await room.did(order, 10, 1, null, { report_date: day(-2) });
    await room.issued(order, [{ item: 'LEG', quantity: 3 }], { date: day(-2) });
    await room.finished(order);
    expect((await room.valued(report)).material).toEqual([10, 20]);
    await room.good(room.press('erp_work_order', 'erp_reopen_work_order', order, 'production'));
    await room.good(room.press('erp_work_order', 'erp_release_work_order', order, 'production'));
    await room.undo(report, day(-2));
    expect((await room.valued(report)).material).toEqual([0, 0]);
    expect([await room.inStock('DESK'), await room.costOf(order), await room.lost()]).toMatchObject([[0, 0], { material: 30, made_value: 0, in_progress: 30 }, []]);
  });

  it('an order that was settled before takes no turn in a circle when nothing in it changes, also when the job looks at it once more (rule 130)', async () => {
    await room.receive(day(-6), 'DESK', 5, 10);
    const first = await makes('DESK', 'LEG');
    const finished = await makes('TOP', 'DESK');
    await room.issued(finished, [{ item: 'DESK', quantity: 1 }], { date: day(-4) });
    await room.did(finished, 10, 1, null, { report_date: day(-4) });
    await room.finished(finished);
    for (const action of ['erp_reopen_work_order', 'erp_release_work_order']) await room.good(room.press('erp_work_order', action, first, 'production'));
    const last = await makes('LEG', 'TOP');
    await room.receive(day(-2), 'TOP', 1, 40);
    const report = (await room.create('production', 'erp_production_report', { work_order: last, operation: (await room.operation(last, 10)).id, good_quantity: 1, report_date: day(-1) })).id;
    await room.good(room.press('erp_production_report', 'erp_post_production_report', report, 'production'));
    // The Finish is less than two minutes old, so the job looks at that order again. LEG then has the 25.00 of the TOP, for the order that needs it and was released first.
    await room.run();
    expect([await expectedFor(last), await expectedFor(first)]).toEqual([25, 25]);
  });

  it('an order of which nothing but its cost so far is worked out makes no circle of the others (rule 130)', async () => {
    await room.receive(day(-6), 'TOP', 4, 10);
    const first = await makes('DESK', 'TOP');
    const rework = await makes('TOP', 'TOP');
    await makes('TOP', 'DESK');
    await room.run();
    await room.receive(day(-2), 'TOP', 4, 40);
    for (const action of ['erp_reopen_work_order', 'erp_release_work_order']) await room.good(room.press('erp_work_order', action, first, 'production'));
    // The run values this report and works out the first order. The third has neither, so what the second made comes before what is made of it.
    await room.did(rework, 10, 1, null, { report_date: day(-1) });
    expect(await room.inStock('TOP')).toEqual([9, 210]);
    expect(await expectedFor(first)).toBe(23.33); // 210.00 / 9, and not 200.00 / 8
  });

  it('an order that takes no turn is worked out before those that do: its issue can make items go round on an earlier day (rules 130 and 133)', async () => {
    await room.receive(day(-6), 'TOP', 10, 10);
    await room.receive(day(-6), 'DESK', 10, 100);
    const [desk, top] = [await makes('DESK', 'TOP'), await makes('TOP', 'DESK')];
    await room.run();
    await room.receive(day(-3), 'DESK', 10, 200);
    await room.issued(top, [{ item: 'DESK', quantity: 2 }], { date: day(-3) });
    await room.did(top, 10, 1, null, { report_date: day(-3) });
    await room.did(desk, 10, 1, null, { report_date: day(-3) });
    for (let i = 0; i < 2; i++) {
      await room.earlier(10);
      await room.run();
    }
    // From now on both go round on that day, and the 2 DESK leave at the 100.00 of the day before.
    await room.issued(desk, [{ item: 'TOP', quantity: 1 }], { date: day(-3) });
    const last = await makes('TOP', 'DESK');
    await room.run();
    expect(await room.inStock('DESK')).toEqual([19, 2810]);
    expect(await expectedFor(last)).toBe(147.89); // 2,810.00 / 19
  });

  it('EX-04-165: an issue of a circle is reversed later, dated its day', async () => {
    const [x, y, on] = ['DESK', 'TOP', day(-3)];
    await room.receive(day(-4), x, 2, 100);
    await room.receive(day(-4), y, 2, 10);
    const [a, b] = [await makes(y, x), await makes(x, y)];
    await room.run();
    const issue = await room.issued(a, [{ item: x, quantity: 1 }], { date: on });
    await room.did(a, 10, 1, null, { report_date: on });
    await room.issued(b, [{ item: y, quantity: 1 }], { date: on });
    await room.did(b, 10, 1, null, { report_date: on });
    expect(await room.inStock(y)).toEqual([2, 110]);
    await room.earlier(5);
    await room.good(room.press('erp_material_issue', 'erp_reverse_material_issue', issue, 'manager', { issue_date: on }));
    await room.closeThrough(on);
    const close = () => room.call('accountsManager', 'POST', '/actions/erp_accounts_closing/erp_close_accounts', { params: { closed_through: on } });
    expect(await close()).toMatchObject({ code: 'ACCOUNTS_NOT_CLOSED', message: expect.stringMatching(/being worked out: (DESK, TOP|TOP, DESK)\./) });
    await room.earlier(5);
    await room.run();
    expect(await room.inStock(y)).toEqual([2, 80]);
    expect(await close()).toMatchObject({ ok: true });
    await room.forgetClosing();
  });

  it('what an order lost ends when it is reopened, and the days before keep it (rule 131)', async () => {
    await room.receive(day(-3), 'DESK', 2, 100);
    const order = await rework(4);
    await room.run();
    await room.issued(order, [{ item: 'DESK', quantity: 2 }], { date: day(-2) });
    await room.did(order, 10, 2, null, { report_date: day(-2) });
    await room.issued(order, [{ item: 'DESK', quantity: 2 }], { date: day(-1) });
    await room.finished(order);
    expect(await room.lostOn(order)).toEqual([[T, 'used_again', 200]]);
    tomorrow();
    expect(await room.press('erp_work_order', 'erp_reopen_work_order', order, 'production')).toMatchObject({ ok: true });
    await room.run();
    expect(await room.lostOn(order)).toEqual([[T, 'used_again', 200], [day(0), 'used_again', -200]]);
    expect(await room.costOf(order)).toMatchObject({ in_progress: 200 });
  });

  describe('an order that is released again while the job is at work', () => {
    const later = (minutes = 10) => vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + minutes * 60_000 });
    const reopen = (order: string) => room.good(room.press('erp_work_order', 'erp_reopen_work_order', order, 'production'));
    const release = (order: string) => room.good(room.press('erp_work_order', 'erp_release_work_order', order, 'production'));
    /** Runs the job, and does something once it has read which orders are new, before it values anything. */
    const whileItWorks = async (then: () => Promise<unknown>) => {
      const engine = room.stack.kernel.getService<any>('objectql');
      const { find } = engine;
      let begun = false;
      const spy = vi.spyOn(engine, 'find').mockImplementation(async (...given: any[]) => {
        const answer = await find.apply(engine, given);
        if (!begun && given[0] === 'erp_item_cost' && given[1]?.where && 'orders_from' in given[1].where) {
          begun = true;
          await then();
        }
        return answer;
      });
      try {
        await room.run();
      } finally {
        spy.mockRestore();
      }
      expect(begun).toBe(true);
    };
    /** Counts how often the job takes the row of an order. When it does so again and again, the run is ended. `fails` lets it fail each time. */
    const taking = async (order: string, run: () => Promise<unknown>, fails = false) => {
      const engine = room.stack.kernel.getService<any>('objectql');
      const { find, update } = engine;
      let taken = 0;
      // Not a spy: `whileItWorks` spies on it as well.
      engine.find = async (...given: any[]) => {
        if (taken >= 50) throw new Error('it takes the order again and again');
        return find.apply(engine, given);
      };
      const spy = vi.spyOn(engine, 'update').mockImplementation(async (...given: any[]) => {
        if (given[0] === 'erp_work_order_cost' && given[1].work_order === order) {
          taken++;
          if (fails) throw new Error('the disk is full');
        }
        return update.apply(engine, given);
      });
      try {
        await run();
      } finally {
        spy.mockRestore();
        delete engine.find;
      }
      return taken;
    };

    it.each(['', ', and the accounts are closed through that day'])('keeps what it had lost on the day of its Finish%s (rule 131)', async (closed) => {
      await room.receive(day(-3), 'DESK', 2, 100);
      const order = await rework(4);
      await room.run();
      await room.issued(order, [{ item: 'DESK', quantity: 2 }], { date: day(-2) });
      await room.did(order, 10, 2, null, { report_date: day(-2) });
      await room.issued(order, [{ item: 'DESK', quantity: 2 }], { date: day(-1) });
      await room.finished(order);
      expect(await room.lostOn(order)).toEqual([[T, 'used_again', 200]]);
      tomorrow();
      if (closed) await room.seed('erp_accounts_closing', { closed_through: T });
      await reopen(order);
      await whileItWorks(() => release(order));
      expect(await room.lostOn(order)).toContainEqual([T, 'used_again', 200]);
      later();
      await room.run();
      expect(await room.lostOn(order)).toEqual([[T, 'used_again', 200], [day(0), 'used_again', -200]]);
      if (closed) await room.forgetClosing();
    });

    describe('when the runs leave one of its materials out, and another one changes', () => {
      /** Ten desks of 10 TOP at 20.00 and 40 LEG at 2.50, finished: 300.00 and 90.00 of work. And one BOARD of a SCREW, which has no TOP in it. */
      const made = async () => {
        await room.forgetMadeFrom(); // or a SCREW that another example made of a TOP waits for it too, as it should
        await room.full();
        const { id } = await room.released('DESK', 10);
        await room.receive(day(-20), 'SCREW', 10, 1);
        const other = await makes('BOARD', 'SCREW');
        await room.run();
        await room.did(id, 10, 10, 130);
        await room.did(id, 20, 10, 30);
        await room.finished(id);
        await room.issued(other, [{ item: 'SCREW', quantity: 1 }]);
        await room.did(other, 10, 1);
        await room.finished(other);
        await room.earlier(10);
        await room.run();
        // Nothing is new about the orders themselves, also for the night, which looks a day back: only a material leads the job to them.
        for (const { id: cost } of await room.rows('erp_work_order_cost')) await room.write('erp_work_order_cost', { id: cost, looked_at: new Date(Date.now() + 2 * 86_400_000).toISOString() });
        expect([await room.costOf(id), await room.costOf(other)]).toMatchObject([{ material: 300, total: 390 }, { material: 1 }]);
        // From day -19 on a LEG is worth 3.50 and a SCREW 2.00. And of TOP something is new, but two runs ended at it.
        await room.receive(day(-19), 'LEG', 1000, 4.5);
        await room.receive(day(-19), 'SCREW', 10, 3);
        await room.receive(day(0), 'TOP', 1, 20);
        const [{ id: top }] = await room.rows('erp_item_cost', { item: room.idOf('TOP') });
        await room.write('erp_item_cost', { id: top, runs_ended: 2 });
        return { id, other };
      };
      /** Whether the job still has to go to the orders that used it. */
      const marked = async (item: string) => (await room.rows('erp_item_cost', { item: room.idOf(item) }))[0].orders_from != null;
      const night = async () => {
        const job = room.stack.kernel.getService<any>('job');
        await job.trigger('erp_work_out_costs_again');
        return (await job.getExecutions('erp_work_out_costs_again')).at(-1).error;
      };

      it('it is worked out by the run after the night that values that one (hoterp#954)', async () => {
        const { id } = await made();
        expect(await night()).toBeUndefined();
        // TOP was valued after everything else, so the order waits.
        expect([await marked('LEG'), await room.costOf(id)]).toMatchObject([true, { material: 300, total: 390 }]);
        await room.run();
        // 200.00 of TOP and 40 × 3.50 of LEG.
        expect([await marked('LEG'), await room.costOf(id), await room.inStock('DESK')]).toMatchObject([false, { material: 340, total: 430, made_value: 430 }, [10, 430]]);
      });

      it('by day it waits, and orders without that one do not: nothing else is held up for them', async () => {
        const { id, other } = await made();
        for (let i = 0; i < 2; i++) {
          expect(await room.failing()).toContain('The cost of TOP was not worked out');
          expect([await room.costOf(id), await room.costOf(other)]).toMatchObject([{ material: 300 }, { material: 2 }]);
          expect([await marked('LEG'), await marked('SCREW')]).toEqual([true, false]);
        }
        expect(await night()).toBeUndefined();
        await room.run();
        expect([await marked('LEG'), await room.costOf(id)]).toMatchObject([false, { total: 430 }]);
      });

      it('and when nothing is left out and the order itself fails that night, the next run works it out', async () => {
        const { id } = await made();
        const [{ id: top }] = await room.rows('erp_item_cost', { item: room.idOf('TOP') });
        await room.write('erp_item_cost', { id: top, runs_ended: null });
        expect(await taking(id, async () => expect(await night()).toContain('the disk is full'), true)).toBeLessThan(10);
        // The night has valued LEG and TOP, and the order that LEG led it to was not worked out.
        expect([await marked('LEG'), await room.costOf(id)]).toMatchObject([true, { material: 300, total: 390 }]);
        await room.run();
        expect([await marked('LEG'), await room.costOf(id), await room.inStock('DESK')]).toMatchObject([false, { material: 340, total: 430, made_value: 430 }, [10, 430]]);
      });
    });

    /** Two orders that are only planned to use each other's product. The first has made one and is finished, and the job has not been there since. */
    const circle = async () => {
      const [a, b] = [await makes('SCREW', 'TOP'), await makes('TOP', 'SCREW')];
      await room.run();
      const { id } = await room.create('shopFloor', 'erp_production_report', { work_order: a, operation: (await room.operation(a, 10)).id, good_quantity: 1, report_date: day(-1) });
      await room.good(room.press('erp_production_report', 'erp_post_production_report', id, 'shopFloor'));
      await room.good(room.press('erp_work_order', 'erp_finish_work_order', a, 'production', { finish_anyway: true }));
      return [a, b] as const;
    };

    it('waits for the next run, also when it is of a circle, and is not taken again and again (rule 130)', async () => {
      const [a] = await circle();
      expect(await taking(a, () => whileItWorks(async () => {
        await reopen(a);
        await release(a);
      }))).toBeLessThan(10);
      later();
      await room.run();
    });

    it('and neither is one of a circle that fails every time', async () => {
      const [a] = await circle();
      expect(await taking(a, async () => expect(await room.failing()).toContain('the disk is full'), true)).toBeLessThan(10);
      later();
      await room.run();
    });

    it('leaves another one that waits for it to the next run, whoever led the job there (rule 131)', async () => {
      await room.receive(day(-6), 'LEG', 10, 10);
      await room.receive(day(-6), 'TOP', 1, 0);
      await room.run();
      const { id: a } = await room.released('DESK', 1, { lines: ['LEG', 'SCREW'].map((item) => ({ item, base_quantity: 1, how_taken: 'by_hand' })), steps: [{ operation_number: 10, name: 'Make', reported: true }] });
      const [b, screw] = [await makes('TOP', 'BOARD'), await makes('SCREW', 'LEG')];
      await room.run();
      const made = await room.did(a, 10, 1, null, { report_date: day(-5) });
      await room.did(b, 10, 1, null, { report_date: day(-5) });
      await room.issued(a, [{ item: 'LEG', quantity: 3 }], { date: day(-4) });
      await room.issued(a, [{ item: 'TOP', quantity: 1 }], { date: day(-3) });
      await room.good(room.press('erp_work_order', 'erp_finish_work_order', a, 'production', { finish_anyway: true }));
      await room.run();
      expect(await room.valued(made)).toEqual({ material: [10, 20], work: [0, 0] });
      const on = day(-4);
      tomorrow();
      await room.run();
      later();
      await room.issued(b, [{ item: 'DESK', quantity: 1 }], { date: on });
      later();
      await reopen(screw);
      await whileItWorks(() => release(screw));
      later();
      await room.run();
      expect(await room.valued(made)).toEqual({ material: [10, 0], work: [0, 0] });
      expect(await room.lostOn(a)).toEqual([[T, 'used_again', 20]]);
    });
  });
});
