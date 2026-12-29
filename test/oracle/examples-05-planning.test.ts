/** The worked examples of docs/stages/05/examples.md about planning, on the model. Items, bills and the usual stock are those of `planning-bench.ts`. */
import { beforeEach, describe, expect, it } from 'vitest';
import { bought, buy, change, confirm, countOf, holds, issue, model, onDay, OK, orderLines, refusedBy, reopen, reserved, sold, start, T, using } from './bench';
import { did, issueFor, ok, plan, recipe, toMake, without as rework } from './making-bench';
import type { Model } from './model';
import { workOut } from './planning';
import { allowedOutcomes } from './orders';
import { beginPlanning, brings, cover, draftBrings, everything, kept, late, messages, needs, of, off, pin, planItem, readiness, run, suggested, usualStock } from './planning-bench';

beforeEach(() => beginPlanning());

const ALL_LEVELS = [['BOARD', 20, 15, 8], ['DESK', 26, 20, 18], ['GLUE', 2.5, 18, 14], ['LEG', 100, 18, 8], ['SCREW', 200, 18, 13], ['TOP', 16, 18, 15]];
const without = (...items: string[]) => ALL_LEVELS.filter(([item]) => !items.includes(item as string));

describe('working out the plan', () => {
  it('EX-05-01 all levels at once', () => {
    everything();
    expect(reserved('S1')).toEqual(['4']);
    expect(suggested()).toEqual(ALL_LEVELS);
    expect(messages()).toEqual([]);
    expect(['DESK', 'TOP', 'LEG', 'SCREW', 'GLUE', 'BOARD'].map((item) => cover(item))).toEqual([0, 0, 36, 163, 2.2, 3]);
    expect(late()).toEqual([]);
  });

  it('EX-05-02 two orders share what is there', () => {
    usualStock();
    sold('S1', [['DESK', 30, { due: T(20) }]]);
    sold('S2', [['DESK', 10, { due: T(12) }]]);
    run();
    expect(reserved('S2')).toEqual(['0']);
    expect(suggested('DESK')).toEqual([['DESK', 10, 12, 10], ['DESK', 26, 20, 18]]);
    expect(suggested('TOP', 'LEG', 'SCREW', 'GLUE', 'BOARD')).toEqual([['BOARD', 40, 15, 8], ['GLUE', 2.5, 18, 14], ['LEG', 150, 18, 8], ['SCREW', 400, 18, 13], ['TOP', 26, 18, 15]]);
  });

  it('EX-05-03 it cannot be there in time', () => {
    sold('S', [['DESK', 10, { due: T(6) }]]);
    run();
    expect(suggested()).toEqual([['BOARD', 20, 1, 0], ['DESK', 10, 6, 4], ['GLUE', 2.5, 4, 0], ['LEG', 50, 4, 0], ['SCREW', 400, 4, 0], ['TOP', 10, 4, 1]]);
    expect(readiness()).toEqual([['BOARD', 7, 6], ['DESK', 12, 6], ['GLUE', 4, 0], ['LEG', 10, 6], ['SCREW', 5, 1], ['TOP', 10, 6]]);
    expect(late()).toEqual([['S', 10, 6, 12]]);
  });

  it('EX-05-04 one for one', () => {
    needs([4, 10], [3, 12], [2, 12], [5, 30]);
    run();
    expect(suggested('PIN')).toEqual([['PIN', 4, 10, 5], ['PIN', 5, 12, 7], ['PIN', 5, 30, 25]]);
  });

  it('EX-05-05 seven days together', () => {
    pin({ together: 7 });
    needs([4, 10], [3, 12], [2, 17], [6, 18], [5, 30]);
    run();
    expect(suggested('PIN')).toEqual([['PIN', 9, 10, 5], ['PIN', 6, 18, 13], ['PIN', 5, 30, 25]]);
  });

  it('EX-05-06 smallest order and multiples', () => {
    pin({ smallest: 25, multiples: 12 });
    needs([4, 10], [40, 20]);
    run();
    expect(suggested('PIN')).toEqual([['PIN', 36, 10, 5], ['PIN', 36, 20, 15]]);
    expect(cover()).toBe(28);
    beginPlanning();
    pin({ smallest: 25, multiples: 12 });
    needs([40, 10]);
    run();
    expect(suggested('PIN')).toEqual([['PIN', 48, 10, 5]]);
  });

  const minimum = (quantity: number, warehouse = 'MAIN', target = 100) => expect(model.saveLevel({ item: 'PIN', warehouse, minimum: quantity, target })).toEqual(OK);

  it('EX-05-07 the minimum', () => {
    for (const [reserve, answer] of [['by hand', [15, 10, 5]], ['when confirmed', [15, 5, 0]]] as const) {
      beginPlanning();
      minimum(20);
      holds([['PIN', 30]]);
      sold('N1', [['PIN', 25, { due: T(10) }]], { reserve });
      run();
      expect(suggested('PIN')).toEqual([['PIN', ...answer]]);
    }
    beginPlanning();
    minimum(20);
    holds([['PIN', 12]]);
    run();
    expect(suggested('PIN')).toEqual([['PIN', 8, 5, 0]]);
    expect(readiness().find(([item]) => item === 'PIN')).toEqual(['PIN', 5, 0]);
    beginPlanning();
    minimum(20);
    brings('P', 20, 9);
    run();
    expect([suggested('PIN'), messages()]).toEqual([[], []]);
  });

  it('EX-05-08 of a reorder level', () => {
    minimum(20);
    const look = () => {
      model.checkLevels();
      return model.levels().find(({ item }) => item === 'PIN');
    };
    expect(look()).toMatchObject({ projected: null, low: false, suggested: null });
    expect(model.orderLow([{ item: 'PIN', warehouse: 'MAIN' }], 'O')).toMatchObject({ ok: true, made: [], left: [{ item: 'PIN', why: 'planned by need' }] });
    run();
    expect(look()).toMatchObject({ projected: null, low: false, suggested: null });
    expect(suggested('PIN')).toEqual([['PIN', 20, 5, 0]]);
  });

  it('EX-05-09 an item planned by level', () => {
    planItem({ item: 'SCREW', planned: 'by level' });
    everything();
    expect(suggested()).toEqual(without('SCREW'));
    const look = () => {
      model.checkLevels();
      const { projected, low, suggested: more } = model.levels()[0];
      return [projected, low, more];
    };
    expect(look()).toEqual(['500', false, null]);
    expect(model.planning.accept('make', of('DESK'), 'M')).toEqual({ ok: true, made: ['M-1'], left: [] });
    expect(look()).toEqual(['500', false, null]);
    ok(model.making.release('M-1'));
    expect(look()).toEqual(['63', true, '937']);
  });

  it('EX-05-10 a made item without a bill', () => {
    beginPlanning(false);
    everything();
    expect(suggested()).toEqual(without('TOP', 'BOARD'));
    expect(model.planning.plan()!.couldNot).toEqual([{ item: 'TOP', why: 'no active bill' }]);
    expect(model.planning.plan()!.misses).toEqual([]);
    expect(model.planning.suggestions().find(({ item }) => item === 'DESK')).toMatchObject({ readyOn: null, waitsFor: ['TOP'] });
    expect(model.planning.plan()!.late).toMatchObject([{ order: 'S1', possible: null, waitsFor: ['TOP'] }]);
  });

  it('EX-05-11 made from each other', () => {
    usualStock();
    sold('S1', [['DESK', 30, { due: T(20) }]]);
    // Rule 102 lets no such bill through one after the other, so it is written into what the run reads.
    const books = (glue: boolean) => {
      const found = model.planning.read();
      found.items.find(({ code }) => code === 'BOARD')!.by = 'making';
      found.bills.push({ item: 'BOARD', makes: 1, lines: [{ item: 'TOP', quantity: 1 }, ...(glue ? [{ item: 'GLUE', quantity: 1 }] : [])] });
      return found;
    };
    const look = (glue: boolean) => {
      const { suggestions, couldNot, misses, late: list } = workOut(books(glue));
      return { suggestions: suggestions.map(({ item, quantity, neededOn, on }) => [item, Number(quantity), off(neededOn), off(on)]), couldNot, misses: misses.filter(({ item }) => item === 'GLUE'), list };
    };
    const inCircle = [{ item: 'BOARD', why: 'made from itself' }, { item: 'TOP', why: 'made from itself' }];
    expect(look(false)).toMatchObject({ suggestions: without('TOP', 'BOARD'), couldNot: inCircle, misses: [], list: [{ order: 'S1', possible: null, waitsFor: ['TOP'] }] });
    expect(look(true)).toMatchObject({ suggestions: without('TOP', 'BOARD'), couldNot: inCircle, misses: [{ item: 'GLUE', of: 'BOARD' }] });
  });

  it('EX-05-12 several warehouses, one place', () => {
    for (const code of ['RETURNS', 'THIRD']) expect(model.saveWarehouse(code)).toEqual(OK);
    expect(model.planning.saveWarehouse('RETURNS', 'not at all')).toEqual(OK);
    for (const [warehouse, quantity] of [['MAIN', 5], ['SHOP', 7], ['RETURNS', 100]] as const) holds([['PIN', quantity]], { to: warehouse });
    sold('S', [['PIN', 20, { due: T(10), warehouse: 'SHOP' }]], { reserve: 'by hand' });
    const look = () => {
      run();
      return model.planning.suggestions().filter(({ item }) => item === 'PIN').map(({ place, quantity }) => [place, quantity]);
    };
    expect(look()).toEqual([['MAIN', '8']]);
    expect(model.planning.saveWarehouse('THIRD', { with: 'SHOP' })).toEqual(refusedBy(252));
    expect(model.planning.saveWarehouse('SHOP', 'by itself')).toEqual(OK);
    expect(look()).toEqual([['SHOP', '13']]);
    expect(model.planning.saveWarehouse('THIRD', { with: 'SHOP' })).toEqual(OK);
    expect(model.planning.places()).toEqual({ places: { MAIN: ['MAIN'], SHOP: ['SHOP', 'THIRD'] }, leftOut: ['RETURNS'] });
  });

  it('EX-05-13 more reserved than there is', () => {
    holds([['PIN', 10]]);
    needs([10, 20]);
    expect(reserved('N1')).toEqual(['10']);
    expect(issue([['PIN', 4]], 'scrap')).toEqual(OK);
    run();
    expect(suggested('PIN')).toEqual([['PIN', 4, 20, 15]]);
  });

  it('EX-05-14 dates that are missing or past', () => {
    const rest = { reserve: 'by hand', date: T(-10) } as const;
    sold('A', [['PIN', 3, { due: T(-4) }]], rest);
    sold('B', [['PIN', 2, { wanted: T(8) }]], rest);
    sold('C', [['PIN', 1]], rest);
    brings('P', 2, -1, 'PIN', { date: T(-10) });
    run();
    expect(suggested('PIN')).toEqual([['PIN', 2, 0, 0], ['PIN', 2, 8, 3]]);
    expect(readiness().filter(([item]) => item === 'PIN')).toEqual([['PIN', 5, 5], ['PIN', 8, 0]]);
    expect(late()).toEqual([['A', 3, -4, 5], ['C', 1, 0, 5]]);
    holds([['PIN', 10]]);
    run();
    expect(late()).toEqual([['A', 3, -4, 0]]);
  });
});

describe('what is on order', () => {
  it('EX-05-15 needed earlier', () => {
    brings('P', 20, 15);
    needs([20, 10]);
    run();
    expect([suggested('PIN'), messages(), late()]).toEqual([[], [['needed earlier', 'P', 10]], [['N1', 20, 10, 15]]]);
  });

  it('EX-05-16 too early', () => {
    brings('P', 20, 15);
    needs([20, 30]);
    run();
    expect(messages()).toEqual([['too early', 'P', 30]]);
    beginPlanning();
    brings('P', 20, 15);
    needs([20, 22]);
    run();
    expect(messages()).toEqual([]);
  });

  it('EX-05-17 less needed, not needed', () => {
    const look = (there: number) => {
      beginPlanning();
      pin({ multiples: 10 });
      if (there > 0) holds([['PIN', there]]);
      brings('P', 40, 15);
      needs([23, 20]);
      run();
      return messages();
    };
    expect(look(0)).toEqual([['less needed', 'P', 30]]);
    expect(look(50)).toEqual([['not needed', 'P', null]]);
  });

  it('EX-05-18 two messages for one line', () => {
    holds([['PIN', 5]]);
    needs([20, 10], [10, 20]);
    brings('P', 30, 15);
    run();
    expect(messages()).toEqual([['needed earlier', 'P', 10], ['less needed', 'P', 25]]);
  });

  it('EX-05-19 bought for somebody', () => {
    sold('S1', [['PIN', 10, { due: T(20) }]]);
    sold('S2', [['PIN', 4, { due: T(10) }]]);
    bought('P', [['PIN', 12, { due: T(8), for: { order: 'S1', line: 1 } }]]);
    run();
    expect(suggested('PIN')).toEqual([['PIN', 2, 10, 5]]);
    expect(messages()).toEqual([]);
  });

  it('EX-05-20 drafts count', () => {
    usualStock();
    sold('S1', [['DESK', 30, { due: T(20) }]]);
    draftBrings('P', 50, 15, 'LEG');
    expect(model.planning.saveRequest('R', [{ item: 'LEG', warehouse: 'MAIN', quantity: 60, neededBy: T(15) }])).toEqual(OK);
    run();
    expect(suggested()).toEqual(without('LEG'));
    expect(messages()).toEqual([['less needed', 'R', 50]]);
  });
});

describe('runs', () => {
  it('EX-05-21 nothing is new', () => {
    everything();
    const before = kept();
    run();
    expect(kept()).toEqual(before);
    expect(before).toHaveLength(6);
  });

  /** The clock of these moves in minutes. */
  let minutes: number;
  const byTheMinute = () => {
    minutes = 0;
    // The same company on a clock that stands still between two steps.
    const at = Date.UTC(2026, 11, 23, 12);
    let tick = 0;
    return start({ now: () => at + minutes * 60_000 + tick++ });
  };
  const company = (fresh: Model) => {
    fresh.saveItem({ code: 'PIN', unit: 'piece', decimals: 0, supplier: 'MILL' });
    fresh.planning.saveSettings({ main: 'MAIN' });
    fresh.planning.saveItem({ item: 'PIN', by: 'buying', days: 5 });
    return fresh;
  };
  const inMinutes = <R>(work: () => R) => using(company(byTheMinute()), work);

  it('EX-05-22 a run that stops', () => inMinutes(() => {
    needs([4, 10]);
    run();
    const [before, plan1] = [suggested(), model.planning.plan()];
    sold('N2', [['PIN', 5, { due: T(12) }]]);
    expect(model.planning.calculate('Ann')).toEqual(OK);
    const stopped = model.planning.begin()!;
    expect(model.planning.readAndCalculate(stopped)).toBe(true);
    expect(model.planning.take(stopped)).toBe('writing');
    minutes = 9;
    expect(model.planning.begin()).toBe(null);
    minutes = 11;
    const next = model.planning.begin()!;
    expect(next).toMatchObject({ run: stopped.run });
    model.planning.readAndCalculate(next);
    expect([suggested(), model.planning.plan()]).toEqual([before, plan1]);
    // The one that was given up can write nothing any more.
    expect([model.planning.write(stopped), suggested()]).toEqual([false, before]);
    expect(model.planning.take(next)).toBe('writing');
    expect(model.planning.write(next)).toBe(true);
    expect(suggested()).toEqual([['PIN', 4, 10, 5], ['PIN', 5, 12, 7]]);
    expect(model.planning.plan()!.at).toBeGreaterThan(plan1!.at);
  }));

  it('EX-05-23 pressed by five people', () => {
    const answers = [1, 2, 3, 4, 5].map((person) => model.planning.calculate(`${person}`));
    expect(answers).toEqual([OK, ...[1, 2, 3, 4].map(() => refusedBy(262))]);
    expect(model.planning.runs().map(({ status }) => status)).toEqual(['waiting']);
  });

  it('EX-05-74 accepting while a run writes', () => {
    needs([4, 10]);
    run();
    const ticked = of('PIN');
    expect(model.planning.calculate('Ann')).toEqual(OK);
    const attempt = model.planning.begin()!;
    model.planning.readAndCalculate(attempt);
    model.planning.take(attempt);
    expect(model.planning.accept('order', ticked, 'O')).toEqual(refusedBy(264));
    expect(model.orders()).toEqual(['N1']);
    model.planning.write(attempt);

    expect(model.planning.calculate('Ann')).toEqual(OK);
    const second = model.planning.begin()!;
    model.planning.readAndCalculate(second);
    expect(model.planning.accept('order', ticked, 'O')).toEqual({ ok: true, made: ['O-1'], left: [] });
    expect(model.planning.take(second)).toBe('read again');
    model.planning.readAndCalculate(second);
    expect(model.planning.take(second)).toBe('writing');
    model.planning.write(second);
    expect(suggested('PIN')).toEqual([]);
  });

  it('EX-05-78 a run that dies while it writes', () => inMinutes(() => {
    needs([4, 10], [5, 12]);
    run();
    const before = model.planning.plan();
    expect(model.planning.calculate('Ann')).toEqual(OK);
    const die = () => {
      const attempt = model.planning.begin()!;
      model.planning.readAndCalculate(attempt);
      model.planning.take(attempt);
    };
    die();
    expect(model.planning.accept('order', of('PIN').slice(0, 1), 'O')).toEqual(refusedBy(264));
    minutes = 11;
    const second = model.planning.begin()!;
    expect(model.planning.accept('order', of('PIN').slice(0, 1), 'O')).toMatchObject({ ok: true, made: ['O-1'] });
    model.planning.readAndCalculate(second);
    model.planning.take(second);
    minutes = 22;
    die();
    minutes = 33;
    expect(model.planning.begin()).toBe(null);
    expect(model.planning.runs().at(-1)).toMatchObject({ status: 'failed', started: 3 });
    expect(model.planning.plan()).toEqual(before);
    expect(model.planning.accept('order', of('PIN'), 'Q')).toMatchObject({ ok: true, made: ['Q-1'] });
  }));
});

describe('accepting', () => {
  const order = (...items: string[]) => model.planning.accept('order', of(...items), 'O');
  /** The lines of a draft purchase order: item, quantity, expected on. */
  const linesOf = (id: string) => model.order(id).lines.map(({ item, ordered: _, quantity, due }) => [item, Number(quantity), off(due)]);

  it('EX-05-24 from a suggestion to a draft, EX-05-65 a forgotten draft', () => {
    everything();
    const makeOnly = suggested('TOP', 'SCREW', 'GLUE');
    expect(model.planning.accept('make', of('DESK'), 'M')).toEqual({ ok: true, made: ['M-1'], left: [] });
    expect(order('LEG', 'BOARD')).toEqual({ ok: true, made: ['O-1'], left: [] });
    expect(model.making.order('M-1')).toMatchObject({ product: 'DESK', quantity: '26', status: 'draft', revision: 0, from: 'MAIN', to: 'MAIN', start: T(18), due: T(20) });
    expect(model.order('O-1')).toMatchObject({ partner: 'MILL', status: 'draft' });
    expect(linesOf('O-1').sort()).toEqual([['BOARD', 20, 15], ['LEG', 100, 18]]);
    run();
    expect(suggested()).toEqual(makeOnly);
    expect(messages()).toEqual([]);

    onDay(8, run);
    expect(messages().filter(([, document]) => document === 'O-1')).toEqual([]);
    onDay(9, run);
    const drafts = () => model.planning.messages().filter(({ kind, document }) => kind === 'still a draft' && document === 'O-1');
    expect(onDay(9, drafts).map(({ item, would }) => [item, off(would)])).toEqual([['BOARD', 8], ['LEG', 8]]);

    // EX-05-67, its second half.
    for (const { id } of onDay(9, drafts)) expect(onDay(9, () => model.planning.seen(id))).toEqual(OK);
    onDay(15, run);
    expect(onDay(15, drafts)).toEqual([]);
    onDay(16, run);
    expect(onDay(16, drafts)).toHaveLength(2);
  });

  it('EX-05-25 a late one', () => {
    sold('S', [['DESK', 10, { due: T(6) }]]);
    run();
    const others = suggested('BOARD', 'DESK', 'GLUE', 'SCREW', 'TOP');
    expect(order('LEG')).toMatchObject({ made: ['O-1'], left: [] });
    expect(linesOf('O-1')).toEqual([['LEG', 50, 10]]);
    run();
    expect(messages()).toEqual([['needed earlier', 'O-1', 4]]);
    expect(suggested()).toEqual(others);
  });

  it('EX-05-26 less is needed by now', () => {
    const look = (counted: number) => {
      beginPlanning();
      everything();
      expect(countOf('LEG', counted)).toEqual(OK);
      const answer = order('LEG', 'BOARD');
      const left = answer.ok ? answer.left.map(({ why }) => why) : ['refused'];
      return [linesOf('O-1').map(([item, quantity, day]) => [item, quantity, day]).sort(), left];
    };
    const both = [['BOARD', 20, 15], ['LEG', 100, 18]];
    expect(look(47)).toEqual([both, []]);
    expect(look(54)).toEqual([[['BOARD', 20, 15]], ['would be different now']]);
    expect(look(33)).toEqual([both, []]);
  });

  it('EX-05-27 twenty people at once', () => {
    const prepare = () => {
      beginPlanning();
      everything();
      return model;
    };
    const press = (on: Model, person: number) => using(on, () => void model.planning.accept('order', kept(), `O ${person}`));
    const outcome = (on: Model) => using(on, () => [...model.orders()].filter((id) => id.startsWith('O')).flatMap((id) => model.order(id).lines.map(({ item }) => item)).sort());
    expect(allowedOutcomes(prepare, Array.from({ length: 20 }, () => press), outcome)).toEqual([['BOARD', 'GLUE', 'LEG', 'SCREW']]);
    prepare();
    const ids = of('LEG', 'BOARD', 'SCREW', 'GLUE');
    model.planning.accept('order', ids, 'O');
    expect(model.planning.accept('order', ids, 'Q')).toEqual({ ok: true, made: [], left: ids.map((id) => ({ id, why: 'taken' })) });
  });

  it('EX-05-28 ordered by hand meanwhile', () => {
    everything();
    bought('P', [['LEG', 100]]);
    expect(order('LEG')).toMatchObject({ made: [], left: [{ why: 'would be different now' }] });
  });

  it('EX-05-62 the earliest first', () => {
    needs([4, 10], [3, 12], [2, 12], [5, 30]);
    run();
    const ids = of('PIN');
    expect(model.planning.accept('order', ids.slice(2), 'O')).toEqual({ ok: true, made: [], left: [{ id: ids[2], why: 'not the earliest' }] });
    expect(model.planning.accept('order', ids, 'O')).toEqual({ ok: true, made: ['O-1'], left: [] });
    expect(linesOf('O-1')).toEqual([['PIN', 4, 10], ['PIN', 5, 12], ['PIN', 5, 30]]);
  });

  it('EX-05-71 by the box', () => {
    expect(model.saveSupplierItem({ item: 'SCREW', supplier: 'PAINTCO', unit: 'box', currency: 'USD', price: 9 })).toEqual(OK);
    everything();
    order('SCREW');
    expect(model.order('O-1').lines).toMatchObject([{ quantity: '1', unit: 'box', price: '9' }]);
    // 300 SCREW, if they did not come in multiples of 200, and 100 if a box held 7.
    for (const [quantity, holding, there] of [[300, 200, { quantity: '1.5', unit: 'box', price: '9' }], [100, 7, { quantity: '100', unit: 'piece', price: null }]] as const) {
      beginPlanning();
      planItem({ item: 'SCREW', by: 'buying', days: 5 });
      expect(model.saveUnit('SCREW', 'box', holding)).toEqual(OK);
      expect(model.saveSupplierItem({ item: 'SCREW', supplier: 'PAINTCO', unit: 'box', currency: 'USD', price: 9 })).toEqual(OK);
      if (quantity > 100) sold('S', [['SCREW', quantity - 100, { due: T(1) }]]);
      run();
      expect(order('SCREW')).toMatchObject({ made: ['O-1'] });
      expect(model.order('O-1').lines).toMatchObject([there]);
    }
  });

  it('EX-05-75 a deleted draft', () => {
    everything();
    model.planning.accept('make', of('DESK'), 'M');
    order('LEG', 'BOARD');
    expect(model.deleteOrder('O-1')).toEqual(OK);
    expect(model.planning.accept('order', of('SCREW'), 'Q')).toEqual({ ok: true, made: ['Q-1'], left: [] });
    run();
    expect(suggested('LEG', 'BOARD')).toEqual([['BOARD', 20, 15, 8], ['LEG', 100, 18, 8]]);
  });

  it('EX-05-77 the other one was cancelled', () => {
    needs([4, 10], [3, 12], [2, 12], [5, 30]);
    run();
    const [first, ...others] = of('PIN');
    expect(model.cancel('N4')).toEqual(OK);
    expect(model.planning.accept('order', [first], 'O')).toMatchObject({ made: ['O-1'], left: [] });
    expect(model.planning.accept('order', others, 'Q')).toEqual({ ok: true, made: ['Q-1'], left: [{ id: others[1], why: 'would be different now' }] });
    expect(linesOf('Q-1')).toEqual([['PIN', 5, 12]]);
    beginPlanning();
    needs([4, 10], [3, 12], [2, 12], [5, 30]);
    run();
    const [unwanted, ...fives] = of('PIN');
    expect(model.cancel('N1')).toEqual(OK);
    expect(model.planning.accept('order', [unwanted, ...fives], 'O')).toEqual({ ok: true, made: ['O-1'], left: [{ id: unwanted, why: 'would be different now' }] });
    expect(linesOf('O-1')).toEqual([['PIN', 5, 12], ['PIN', 5, 30]]);
  });

  it('EX-05-30 the same quantity, another need', () => {
    pin({ multiples: 50 });
    expect(model.saveLevel({ item: 'PIN', warehouse: 'MAIN', minimum: 10, target: 10 })).toEqual(OK);
    needs([50, 40]);
    run();
    expect(suggested('PIN')).toEqual([['PIN', 50, 5, 0], ['PIN', 50, 40, 35]]);
    expect(countOf('PIN', 10)).toEqual(OK);
    const [first] = of('PIN');
    expect(model.planning.accept('order', [first], 'O')).toEqual({ ok: true, made: [], left: [{ id: first, why: 'would be different now' }] });

    beginPlanning();
    pin({ multiples: 10 });
    sold('S', [['PIN', 3, { due: T(-4) }]], { reserve: 'by hand', date: T(-10) });
    run();
    expect(suggested('PIN')).toEqual([['PIN', 10, 0, 0]]);
    expect(countOf('PIN', 2)).toEqual(OK);
    onDay(1, () => expect(order('PIN')).toEqual({ ok: true, made: ['O-1'], left: [] }));
    expect(linesOf('O-1')).toEqual([['PIN', 10, 6]]);

    beginPlanning();
    expect(model.saveLevel({ item: 'PIN', warehouse: 'MAIN', minimum: 20, target: 20 })).toEqual(OK);
    run();
    expect(suggested('PIN')).toEqual([['PIN', 20, 5, 0]]);
    expect(countOf('PIN', 12)).toEqual(OK);
    const [twenty] = of('PIN');
    expect(order('PIN')).toEqual({ ok: true, made: [], left: [{ id: twenty, why: 'would be different now' }] });
  });

  it('EX-05-131 ticked, and gone', () => {
    expect(model.saveItem({ code: 'BOLT', unit: 'piece', decimals: 0, supplier: 'MILL' })).toEqual(OK);
    planItem({ item: 'BOLT', by: 'buying', days: 5 });
    sold('S', [['BOLT', 10, { due: T(10) }], ['SCREW', 10, { due: T(10) }]]);
    run();
    const old = of('BOLT', 'SCREW');
    const screw = suggested('SCREW');
    expect(old).toHaveLength(2);
    brings('P', 10, 10, 'BOLT');
    run();
    expect(suggested('BOLT', 'SCREW')).toEqual(screw);
    for (const way of ['order', 'request'] as const) expect(model.planning.accept(way, old, 'O')).toMatchObject({ ok: false, rule: 263, says: expect.stringContaining('1 of 2') });
    // Also when the supplier that was chosen is inactive: that it is gone is said, and not both.
    model.saveSupplier({ code: 'GONE', active: false });
    expect(model.planning.accept('order', old, 'O', { supplier: 'GONE' })).toMatchObject({ ok: false, rule: 263, says: expect.stringContaining('1 of 2') });
    expect([model.orders(), suggested('SCREW')]).toEqual([['S', 'P'], screw]);
    expect(order('SCREW')).toEqual({ ok: true, made: ['O-1'], left: [] });
    expect(model.order('O-1').lines.map(({ item }) => item)).toEqual(['SCREW']);
  });

  it('EX-05-80 two levels in one press', () => {
    const drafts = () => model.making.orders().map((id) => model.making.order(id)).map(({ product, quantity }) => [product, Number(quantity)]);
    everything();
    expect(model.planning.accept('make', of('DESK', 'TOP'), 'M')).toEqual({ ok: true, made: ['M-1', 'M-2'], left: [] });
    expect(drafts()).toEqual([['DESK', 26], ['TOP', 16]]);
    beginPlanning();
    everything();
    expect(countOf('DESK', 8)).toEqual(OK);
    const [desk] = of('DESK');
    expect(model.planning.accept('make', of('DESK', 'TOP'), 'M')).toEqual({ ok: true, made: ['M-1'], left: [{ id: desk, why: 'would be different now' }] });
    expect(drafts()).toEqual([['TOP', 16]]);
    beginPlanning();
    everything();
    expect(countOf('TOP', 22)).toEqual(OK);
    const [top] = of('TOP');
    expect(model.planning.accept('make', of('DESK', 'TOP'), 'M')).toEqual({ ok: true, made: ['M-1'], left: [{ id: top, why: 'would be different now' }] });
    expect(drafts()).toEqual([['DESK', 26]]);
  });
});

describe('reserving by date', () => {
  it('EX-05-29 an order in three months', () => {
    const both = () => {
      beginPlanning();
      holds([['DESK', 10]]);
    };
    const orders = () => {
      sold('A', [['DESK', 8, { wanted: T(90) }]]);
      sold('B', [['DESK', 6, { due: T(5) }]]);
      return reserved('A', 'B');
    };
    both();
    expect(orders()).toEqual(['8', '2']);
    both();
    model.planning.saveSettings({ reserveAhead: 30 });
    expect(orders()).toEqual(['0', '6']);
    expect(model.shareOut()).toEqual(OK);
    expect(onDay(59, () => model.shareOut())).toEqual(OK);
    expect(reserved('A', 'B')).toEqual(['0', '6']);
    expect(onDay(60, () => model.shareOut())).toEqual(OK);
    expect(reserved('A', 'B')).toEqual(['4', '6']);
    both();
    model.planning.saveSettings({ reserveAhead: 30 });
    orders();
    expect(model.reserve('A')).toEqual(OK);
    expect(reserved('A', 'B')).toEqual(['4', '6']);
  });
});

describe('more on planning', () => {
  /** "DESK has a minimum of 5." */
  const fiveDesks = () => expect(model.saveLevel({ item: 'DESK', warehouse: 'MAIN', minimum: 5, target: 10 })).toEqual(OK);

  it('EX-05-61 a minimum never makes anything late', () => {
    fiveDesks();
    run();
    expect(suggested()).toEqual([['BOARD', 10, 7, 0], ['DESK', 5, 12, 10], ['GLUE', 2.5, 10, 6], ['LEG', 50, 10, 0], ['SCREW', 200, 5, 0], ['TOP', 5, 10, 7]]);
    expect(readiness().filter(([, , by]) => by !== 0)).toEqual([]);
  });

  it('EX-05-63 one order instead of two', () => {
    pin({ days: 10, smallest: 250 });
    model.saveLevel({ item: 'PIN', warehouse: 'MAIN', minimum: 100, target: 100 });
    needs([168, 4]);
    run();
    expect(suggested('PIN')).toEqual([['PIN', 268, 4, 0]]);
    expect(readiness().find(([item]) => item === 'PIN')).toEqual(['PIN', 10, 6]);
  });

  it('EX-05-64 what is too much lasts longer than the days together', () => {
    pin({ together: 7, multiples: 10 });
    needs([4, 10], [3, 12], [9, 20]);
    run();
    expect(suggested('PIN')).toEqual([['PIN', 10, 10, 5], ['PIN', 10, 20, 15]]);
    expect(cover()).toBe(4);
  });

  it('EX-05-66 a draft without a date', () => {
    const look = (day: number) => {
      beginPlanning();
      expect(model.planning.saveRequest('R', [{ item: 'PIN', warehouse: 'MAIN', quantity: 60 }], T(-2))).toEqual(OK);
      needs([60, day]);
      run();
      return [model.planning.messages().map((one) => off(one.day)), messages()];
    };
    expect(look(4)).toEqual([[3], [['still a draft', 'R', -1]]]);
    expect(look(20)).toEqual([[3], [['too early', 'R', 20]]]);
    onDay(1, run);
    expect(messages()).toEqual([['too early', 'R', 20]]);
  });

  it('EX-05-67 seen', () => {
    brings('P', 20, 15);
    needs([20, 30]);
    run();
    expect(model.planning.seen(model.planning.messages()[0].id)).toEqual(OK);
    run();
    expect(messages()).toEqual([]);
    expect(model.changeDates('N1', [1], T(40))).toEqual(OK);
    run();
    expect(messages()).toEqual([['too early', 'P', 40]]);
  });

  it('EX-05-68 a little less', () => {
    const look = (quantity: number) => {
      beginPlanning();
      brings('P', 100, 15);
      needs([quantity, 15]);
      run();
      return messages();
    };
    expect(look(97)).toEqual([]);
    expect(look(90)).toEqual([['less needed', 'P', 90]]);
  });

  it('EX-05-69 a work order that is half done', () => {
    holds([['TOP', 4], ['LEG', 16], ['SCREW', 68], ['GLUE', 0.5, 'L1']]);
    toMake('W', 10, 'DESK', { start: T(2), due: T(8) });
    expect(issueFor('W', [['GLUE', '0.5', 'L1']])).toEqual(OK);
    expect(did('W', 10, 4)).toEqual(OK);
    expect(did('W', 20, 4)).toEqual(OK);
    expect(issue([['DESK', 4]], 'own use')).toEqual(OK);
    sold('S', [['DESK', 6, { due: T(8) }]]);
    const { workOrders } = model.planning.read();
    expect(workOrders).toMatchObject([{ quantity: '6', materials: [{ quantity: '6' }, { quantity: '24' }, { quantity: '100' }, { quantity: '0' }] }]);
    run();
    expect(suggested()).toEqual([['BOARD', 20, 0, 0], ['LEG', 50, 2, 0], ['SCREW', 200, 2, 0], ['TOP', 6, 2, 0]]);
    expect(readiness().map(([item, ready]) => [item, ready])).toEqual([['BOARD', 7], ['LEG', 10], ['SCREW', 5], ['TOP', 10]]);
    expect(late()).toEqual([['S', 6, 8, 16]]);
  });

  it('EX-05-70 the buttons for one order', () => {
    usualStock();
    sold('S1', [['DESK', 30, { due: T(20) }]]);
    model.making.install();
    const passedOver = { ok: true, made: [], left: [{ line: 1, item: 'DESK', warehouse: 'MAIN', why: 'planned by need' }] };
    expect(model.making.makeMissing('S1', 'W')).toEqual(passedOver);
    expect(model.requestMissing('S1', 'R')).toEqual(passedOver);
    plan('W', 'DESK', 26, { start: T(18), due: T(20) });
    model.planning.madeFor('W', { document: 'S1', line: 1 });
    run();
    expect(suggested()).toEqual(without('DESK'));
  });

  it('EX-05-72 two levels, one place', () => {
    for (const [warehouse, minimum, there] of [['MAIN', 10, 4], ['SHOP', 5, 8]] as const) {
      expect(model.saveLevel({ item: 'PIN', warehouse, minimum, target: 20 })).toEqual(OK);
      holds([['PIN', there]], { to: warehouse });
    }
    run();
    expect(model.planning.suggestions().filter(({ item }) => item === 'PIN')).toMatchObject([{ place: 'MAIN', quantity: '3' }]);
  });

  it('EX-05-73 a draft that goes beyond its request', () => {
    const look = (ordered: number, close = false) => {
      beginPlanning();
      model.planning.saveRequest('R', [{ item: 'PIN', warehouse: 'MAIN', quantity: 10, neededBy: T(10) }]);
      model.planning.submitRequest('R');
      draftBrings('P', ordered, 10);
      model.planning.ordersFrom('P', 1, { document: 'R', line: 1 });
      needs([15, 10]);
      if (close) model.planning.closeRequest('R');
      run();
      return [suggested('PIN').map(([, quantity]) => quantity), messages()];
    };
    expect(look(15)).toEqual([[], []]);
    expect(look(15, true)).toEqual([[], []]);
    expect(look(10)).toEqual([[5], []]);
  });

  it('EX-05-76 a minimum hurries nobody', () => {
    fiveDesks();
    brings('P', 50, 30, 'LEG');
    run();
    expect(suggested('DESK')).toEqual([['DESK', 5, 12, 10]]);
    expect(readiness().find(([item]) => item === 'DESK')).toEqual(['DESK', 32, 0]);
    expect(messages()).toEqual([]);
    model.planning.accept('make', of('DESK'), 'M');
    run();
    expect([messages(), readiness().filter(([, , by]) => by !== 0)]).toEqual([[], []]);

    beginPlanning();
    planItem({ item: 'DESK', by: 'making', days: 2, smallest: 10 });
    fiveDesks();
    sold('S', [['DESK', 5, { due: T(60) }]]);
    brings('P', 50, 30, 'LEG');
    run();
    expect(suggested('DESK')).toEqual([['DESK', 10, 12, 10]]);
    expect(readiness().find(([item]) => item === 'DESK')).toEqual(['DESK', 32, 20]);
    expect([messages(), late()]).toEqual([[['needed earlier', 'P', 10]], []]);

    beginPlanning();
    sold('S', [['DESK', 5, { due: T(12) }]]);
    brings('P', 50, 30, 'LEG');
    run();
    expect(readiness().find(([item]) => item === 'DESK')).toEqual(['DESK', 32, 20]);
    expect(messages()).toEqual([['needed earlier', 'P', 10]]);
  });

  it('EX-05-79 a minimum that serves a customer too', () => {
    pin({ multiples: 50 });
    expect(model.saveLevel({ item: 'PIN', warehouse: 'MAIN', minimum: 10, target: 20 })).toEqual(OK);
    needs([30, 10]);
    run();
    expect(suggested('PIN')).toEqual([['PIN', 50, 5, 0]]);
    expect(model.planning.suggestions().filter(({ item }) => item === 'PIN')).toMatchObject([{ minimumOnly: false, for: ['minimum', 'N1/1'] }]);
  });

  it('EX-05-94 rework that waits for a purchase order', () => {
    const look = (needed: number, bought = 10) => {
      beginPlanning();
      rework('W', 'PIN', 10, [{ item: 'PIN', quantity: 1, how: 'by hand' }], { start: T(2), due: T(4) });
      if (bought > 0) brings('P', bought, 6);
      needs([10, needed]);
      run();
      return found();
    };
    const found = () => [suggested('PIN').map(([, quantity, day]) => [quantity, day]), messages(), late(), model.planning.plan()!.stuck];
    // What it makes it needs itself, two days before.
    const [own, waits] = [[['needed earlier', 'W', 2]], [{ order: 'W', item: 'PIN' }]];
    expect(look(10)).toEqual([[], [['needed earlier', 'P', 2]], [], []]);
    expect(look(7)).toEqual([[], [['needed earlier', 'P', 2]], [['N1', 10, 7, 8]], []]);
    expect(look(10, 6)).toEqual([[[4, 10]], own, [], waits]);
    expect(look(10, 0)).toEqual([[[10, 10]], own, [], waits]);
    expect(model.planning.accept('order', of('PIN'), 'A')).toMatchObject(OK);
    run();
    expect(found()).toEqual([[], [['needed earlier', 'A-1', 2]], [['N1', 10, 10, 12]], []]);
  });

  /** 10 PIN out of 10 PIN, from T+2 to T+4. */
  const reworks = (id: string, from: string, to: string) => rework(id, 'PIN', 10, [{ item: 'PIN', quantity: 1, how: 'by hand', warehouse: from }], { start: T(2), due: T(4), to });
  const planShop = () => expect(model.planning.saveWarehouse('SHOP', 'by itself')).toEqual(OK);
  const outcome = () => [suggested('PIN'), messages(), late(), model.planning.plan()!.stuck, model.planning.plan()!.couldNot];
  const covers = () => ['MAIN', 'SHOP'].map((place) => cover('PIN', place));

  it('EX-05-106 rework fed from another place', () => {
    planShop();
    holds([['PIN', 10]], { to: 'SHOP' });
    reworks('W1', 'MAIN', 'MAIN');
    reworks('W2', 'SHOP', 'MAIN');
    brings('P', 10, 30);
    needs([20, 60]);
    run();
    expect(outcome()).toEqual([[], [['too early', 'W1', 60], ['needed earlier', 'W2', 2], ['too early', 'P', 60]], [], [], []]);
    expect(covers()).toEqual([0, 0]);
  });

  it('EX-05-107 a circle over two places', () => {
    const look = (...lines: number[]) => {
      beginPlanning();
      planShop();
      reworks('W2', 'SHOP', 'MAIN');
      reworks('W3', 'MAIN', 'SHOP');
      for (const quantity of lines) brings('P', quantity, 30);
      needs([10, 60]);
      run();
      return outcome();
    };
    expect(look(10)).toEqual([[], [['too early', 'W2', 60], ['needed earlier', 'P', 2], ['needed earlier', 'W3', 2]], [], [], []]);
    expect(covers()).toEqual([0, 0]);
    const both = [{ order: 'W2', item: 'PIN' }, { order: 'W3', item: 'PIN' }];
    expect(look()).toEqual([[['PIN', 10, 60, 55]], [['needed earlier', 'W2', 2], ['needed earlier', 'W3', 2]], [], both, []]);
  });

  it('EX-05-108 a draft for nothing', () => {
    const look = (quantity: number) => {
      beginPlanning();
      pin({ by: 'making', days: 12 });
      expect(model.saveItem({ code: 'WIRE', unit: 'piece', decimals: 0 })).toEqual(OK);
      recipe('PIN 1', 'PIN', [{ item: 'WIRE', quantity: 1 }]);
      plan('W', 'PIN', quantity, { due: T(6) });
      needs([4, 30]);
      run();
      return [suggested('PIN'), messages()];
    };
    expect(look(0)).toEqual([[['PIN', 4, 30, 18]], []]);
    expect(look(4)).toEqual([[], [['too early', 'W', 30]]]);
  });

  it('EX-05-109 nobody waits for what is finished', () => {
    reworks('WA', 'MAIN', 'MAIN');
    reworks('WB', 'MAIN', 'MAIN');
    expect(did('WA', 10, 10)).toEqual(OK);
    expect(issue([['PIN', 10]], 'own use')).toEqual(OK);
    expect(model.planning.read().workOrders).toMatchObject([{ quantity: '0', materials: [{ quantity: '10' }] }, { quantity: '10', materials: [{ quantity: '10' }] }]);
    brings('P', 10, 30);
    run();
    expect(outcome()).toEqual([[], [['needed earlier', 'WB', 2], ['needed earlier', 'P', 2]], [], [], []]);
  });

  it('EX-05-110 a line added to a reopened order', () => {
    brings('P', 10, 15);
    needs([15, 20]);
    reopen('P');
    expect(change('P', (lines) => [...lines, ...orderLines([['PIN', 5, { due: T(15) }]])])).toEqual(OK);
    for (const how of ['reopened', 'confirmed']) {
      if (how === 'confirmed') confirm('P');
      expect(model.planning.read().purchases.map(({ confirmed, quantity }) => [confirmed, quantity])).toEqual([[true, '10'], [how === 'confirmed', '5']]);
      run();
      expect([suggested('PIN'), messages()]).toEqual([[], []]);
    }
  });

  it('EX-05-117 half a piece on a draft', () => {
    const look = (quantity: number, unit?: string) => {
      expect(model.planning.saveRequest('R', [{ item: 'PIN', warehouse: 'MAIN', quantity, unit, neededBy: T(10) }])).toEqual(OK);
      run();
      return [suggested('PIN'), messages()];
    };
    needs([10, 10]);
    expect(look(2.5)).toEqual([[['PIN', 8, 10, 5]], []]);
    expect(look(3)).toEqual([[['PIN', 7, 10, 5]], []]);
    expect(look(1, 'box')).toEqual([[['PIN', 10, 10, 5]], []]);
    model.planning.deleteRequest('R');
    draftBrings('P', 2.5, 10);
    run();
    expect([suggested('PIN'), messages()]).toEqual([[['PIN', 8, 10, 5]], []]);
  });

  it.each<[string, () => void]>([
    ['is made inactive', () => expect(model.saveItem({ ...model.item('TOP'), active: false })).toEqual(OK)],
    ['is planned by level', () => planItem({ item: 'TOP', by: 'making', planned: 'by level' })],
  ])('EX-05-130 the product was given up after the run: it %s', (_, giveUp) => {
    // TOP and PIN stand for FRAM and BOLT.
    recipe('TOP 4', 'TOP', [{ item: 'PIN', quantity: 4 }]);
    sold('S', [['TOP', 30, { due: T(20) }]]);
    run();
    expect(suggested('PIN', 'TOP').map(([item, quantity]) => [item, quantity])).toEqual([['PIN', 120], ['TOP', 30]]);
    giveUp();
    const [pins] = of('PIN');
    expect(model.planning.accept('request', [pins], 'R')).toEqual({ ok: true, made: [], left: [{ id: pins, why: 'would be different now' }] });
    expect(model.requests()).toEqual([]);
    run();
    expect(suggested('PIN', 'TOP')).toEqual([]);
  });

  it.each([[false, [['PIN', '20']]], [true, []]])('EX-05-132 the product was given up two levels higher, and Calculate pressed first: %s', (isCalculated, ordered) => {
    beginPlanning(false);
    recipe('DESK 5', 'DESK', [{ item: 'TOP', quantity: 1 }]);
    recipe('TOP 5', 'TOP', [{ item: 'PIN', quantity: 2 }]);
    expect(model.saveItem({ ...model.item('PIN'), supplier: 'MILL' })).toEqual(OK);
    sold('S', [['DESK', 10, { due: T(20) }]]);
    run();
    const shown = () => suggested('DESK', 'PIN', 'TOP').map(([item, quantity]) => [item, quantity]);
    expect(shown()).toEqual([['DESK', 10], ['PIN', 20], ['TOP', 10]]);
    const [[tops], [pins]] = [of('TOP'), of('PIN')];
    expect(model.saveItem({ ...model.item('DESK'), active: false })).toEqual(OK);
    if (isCalculated) {
      run();
      expect(shown()).toEqual([]);
      return;
    }
    expect(model.planning.accept('make', [tops], 'W')).toEqual({ ok: true, made: [], left: [{ id: tops, why: 'would be different now' }] });
    expect(model.planning.accept('order', [pins], 'P')).toMatchObject({ ok: true, made: ['P-1'] });
    expect(model.order('P-1').lines.map(({ item, quantity }) => [item, quantity])).toEqual(ordered);
  });

  it.each([[8, true], [9, false]])('EX-05-129 more decimals than anybody reads, too early after %d days: %s', (tooEarly, isToo) => {
    expect(model.saveUnit('PIN', 'pack', '2.5')).toEqual(OK);
    expect(model.planning.saveSettings({ main: 'MAIN', tooEarly })).toEqual(OK);
    needs([10, 10]);
    expect(model.planning.saveRequest('R', [{ item: 'PIN', warehouse: 'MAIN', quantity: '1.00001', unit: 'pack', neededBy: T(1) }])).toEqual(OK);
    run();
    expect(suggested('PIN')).toEqual([['PIN', 8, 10, 5]]);
    const early = model.planning.messages().filter(({ kind }) => kind === 'too early');
    expect(early.map(({ quantity, day, would }) => [quantity, day, would])).toEqual(isToo ? [['2.50003', T(1), T(10)]] : []);
  });

  it('255 lines of drafts are added up exactly, and only the suggestion is rounded', () => {
    expect(model.saveUnit('PIN', 'pack', '2.5')).toEqual(OK);
    needs([10, 10]);
    // 2.500025 and 2.499975 pins: 5 together.
    const lines = ['1.00001', '0.99999'].map((quantity) => ({ item: 'PIN', warehouse: 'MAIN', quantity, unit: 'pack', neededBy: T(10) }));
    expect(model.planning.saveRequest('R', lines)).toEqual(OK);
    run();
    expect(suggested('PIN')).toEqual([['PIN', 5, 10, 5]]);
  });

  it('EX-05-111 a request ordered to two places', () => {
    const look = (...drafts: [item: string, quantity: number, warehouse: string | undefined][]) => {
      beginPlanning();
      expect(model.saveWarehouse('YARD')).toEqual(OK);
      expect(model.planning.saveWarehouse('YARD', 'not at all')).toEqual(OK);
      expect(model.planning.saveRequest('R', [{ item: 'PIN', warehouse: 'MAIN', quantity: 10, neededBy: T(15) }])).toEqual(OK);
      model.planning.submitRequest('R');
      drafts.forEach(([item, quantity, warehouse], index) => {
        buy(`P${index + 1}`, [[item, quantity, { warehouse, due: T(15) }]]);
        model.planning.ordersFrom(`P${index + 1}`, 1, { document: 'R', line: 1 });
      });
      needs([25, 20]);
    };
    const PINS = [['PIN', 15, 20, 15]];
    for (const elsewhere of [10, 4, 14]) {
      look(['PIN', elsewhere, 'YARD'], ['PIN', 10, 'MAIN']);
      run();
      expect(suggested('PIN')).toEqual(PINS);
    }
    look(['LEG', 10, 'MAIN']);
    sold('L', [['LEG', 15, { due: T(20) }]]);
    run();
    expect(suggested('LEG', 'PIN')).toEqual([['LEG', 50, 20, 10], ...PINS]);
    look(['PIN', 10, undefined]);
    run();
    expect(suggested('PIN')).toEqual(PINS);
  });
});
