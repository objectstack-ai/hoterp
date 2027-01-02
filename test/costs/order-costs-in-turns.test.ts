import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { day } from '../fixtures/stock-company';
import { actsOn, anotherRunChangesNothing, later, tomorrow } from './order-costs-acts';
import { openOrderCosts } from './order-costs-room';

/** Rules 129 to 133 of docs/stages/04/design.md, in the app. The job runs after every posting, as *Cost (part 4C)* of the examples says. The third of three files. */
describe('What a product costs when orders take turns', () => {
  let room: Awaited<ReturnType<typeof openOrderCosts>>;
  const T = day(0);
  beforeAll(async () => {
    room = await openOrderCosts();
    await room.currency('USD');
  });
  afterAll(() => room?.close());
  beforeEach(() => room.start());
  afterEach(() => anotherRunChangesNothing(room));
  const { desks, rework, makes, expectedFor } = actsOn(() => room);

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
