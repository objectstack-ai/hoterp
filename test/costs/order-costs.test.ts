import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import { counted } from '../../src/logic/amounts';
import type { Ctx } from '../../src/logic/context';
import { averageWithout } from '../../src/logic/costs/average';
import { ProductionLossViews, WorkOrderCostViews } from '../../src/views/costs.view';
import { IN_PARTS, NEVER_A_TURN, NIGHT_WITHOUT_TURN, NO_TURN, ONE_TURN, OTHERS_FIRST } from './costing-room';
import { actsOn, anotherRunChangesNothing, later } from './order-costs-acts';
import { openOrderCosts } from './order-costs-room';

/** Rules 129 to 133 of docs/stages/04/design.md, in the app. The job runs after every posting, as *Cost (part 4C)* of the examples says. Three files, because one took CI ten minutes. */
describe('What a product costs', () => {
  let room: Awaited<ReturnType<typeof openOrderCosts>>;
  const T = day(0);
  beforeAll(async () => {
    room = await openOrderCosts();
    await room.currency('USD');
  });
  afterAll(() => room?.close());
  beforeEach(() => room.start());
  afterEach(() => anotherRunChangesNothing(room));
  const { desks, rework, usedAndMade, makes, expectedFor } = actsOn(() => room);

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
});
