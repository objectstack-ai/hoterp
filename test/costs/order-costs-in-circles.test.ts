import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { day } from '../fixtures/stock-company';
import { NEVER_A_TURN, NO_TURN, ONE_TURN } from './costing-room';
import { actsOn, anotherRunChangesNothing, later, tomorrow } from './order-costs-acts';
import { openOrderCosts } from './order-costs-room';

/** Rules 129 to 133 of docs/stages/04/design.md, in the app. The job runs after every posting, as *Cost (part 4C)* of the examples says. The second of three files. */
describe('What a product costs, also in a circle', () => {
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
});
