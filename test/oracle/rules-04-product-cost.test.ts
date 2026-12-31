import { beforeEach, describe, expect, it } from 'vitest';
import { bought, deliver, model, move, moveTo, OK, receive, sendBack, sold, T } from './bench';
import { begin, billed, issued, left, missing, ordered, received, setCost, valueRows, worth } from './cost-bench';
import { converted } from './converting-bench';
import { bringBack, change, did, issueFor, makingThings, release, reopen, without } from './making-bench';
import { brokenCosts, costBooksOf } from './cost-holds';
import type { Material } from './model';
import { brokenProductCosts } from './product-cost-holds';

// What rules 78, 80, 82, 88, 89, 91 and 129 to 133 say beyond their examples, for part 4C: what a product costs. The costing job runs where `run` says so.

const done = (answer: unknown) => expect(answer).toMatchObject(OK);
const day = (n: number) => ({ date: T(n) });
const run = () => model.costs.run();
const costs = () => model.costs.making;
const cost = (order = 'A', n?: number) => costs().cost(order, n === undefined ? undefined : T(n)).together;
const report = (id: string, n?: number) => costs().report(id, n === undefined ? undefined : T(n)).together;
const finish = (order = 'A') => done(model.making.finish(order, { anyway: true }));
const issue = (id: string, item: string, quantity: number, n = 0, order = 'A') => done(issueFor(order, [[item, quantity]], { id, ...day(n) }));
const back = (id: string, item: string, quantity: number, n = 0, order = 'A') => done(bringBack(order, [[item, quantity]], { id, ...day(n) }));
const make = (id: string, quantity: number, n = 0, order = 'A', minutes = 0) => done(did(order, 10, quantity, 0, { id, minutes, ...day(n) }));
const byHand = (...items: string[]): Material[] => items.map((item) => ({ item, quantity: 1, how: 'by hand' }));
const reverse = (id: string, n = 0) => done(model.making.reverse(id, `${id} reversed`, day(n)));

beforeEach(() => {
  begin(true, { workOrderCosts: true });
  makingThings();
  done(model.making.saveWorkCenter({ code: 'BENCH', hourlyRate: 36 }));
});

describe('rule 129: what an order costs', () => {
  it('each report has the rate of its own work center when it is posted, and its amount is rounded by itself', () => {
    without('A', 'DESK', 9, [], { operations: [{ number: 10, name: 'Make', workCenter: 'BENCH', reported: true }, { number: 20, name: 'Look', reported: true }] });
    done(model.making.saveWorkCenter({ code: 'BENCH', hourlyRate: '0.29' }));
    make('P1', 1, 0, 'A', 1);
    make('P2', 1, 0, 'A', 1);
    // 0.00483 each: nothing. Together they would be a cent.
    expect(costs().cost('A').work).toBe('0');
    done(model.making.saveWorkCenter({ code: 'BENCH', hourlyRate: 60 }));
    make('P3', 1, 0, 'A', 7);
    done(did('A', 20, 1, 0, { minutes: 50 }));
    expect(costs().cost('A').work).toBe('7');
  });
  it('a reversed report counts until the day of its reversal, with its work and what it took', () => {
    received('R', [['LEG', 10, 2]], day(-5));
    without('A', 'DESK', 5, [{ item: 'LEG', quantity: 1, how: 'when reported' }], { operations: [{ number: 10, name: 'Make', workCenter: 'BENCH', reported: true }] });
    make('P', 2, -3, 'A', 10);
    run();
    reverse('P', -1);
    run();
    expect([cost('A', -4), cost('A', -3), cost('A', -2), cost('A', -1)]).toEqual(['0', '10', '10', '0']);
  });
});

describe('rule 130: what it is expected to cost', () => {
  it('stays as the first run after a Release worked it out, and is worked out anew after another Release', () => {
    received('R1', [['LEG', 10, 2]], day(-3));
    without('A', 'DESK', 4, byHand('LEG'));
    run();
    received('R2', [['LEG', 10, 4]], day(-2));
    run();
    expect(costs().expected('A')).toMatchObject({ toMake: '4', material: '8' });
    make('P1', 1);
    run();
    reopen('A');
    release('A');
    run();
    expect(costs().expected('A')).toMatchObject({ toMake: '4', material: '12' });
    make('P2', 1);
    run();
    expect([report('P1'), report('P2')]).toEqual(['2', '3']);
  });
  it('stays also when the goods that a set cost was for go back, until Finish (rule 75 of stage 3)', () => {
    received('S', [['LEG', 10, 5]], day(-5));
    bought('P', [['LEG', 10, { price: null }]]);
    done(receive([['P', 1, 10]], { id: 'R', ...day(-5) }));
    done(setCost('E', 'R', 50, day(-5)));
    without('A', 'DESK', 1, byHand('LEG'));
    issue('I', 'LEG', 1, -3);
    make('P1', 1, -3);
    run();
    expect([report('P1'), worth('I')]).toEqual(['27.5', ['-27.5']]);
    done(sendBack('R', [[1, 10]], { id: 'back', ...day(-1) }));
    run();
    expect([report('P1'), worth('I')]).toEqual(['27.5', ['-5']]);
    finish();
    run();
    expect([report('P1'), report('P1', -1)]).toEqual(['5', '27.5']);
  });
  it('a run that meets a new Release values with its amounts what no run has met, also what was posted before it, and nothing else', () => {
    received('R1', [['LEG', 10, 2]], day(-3));
    without('A', 'DESK', 4, byHand('LEG'));
    run();
    make('P1', 1);
    run();
    received('R2', [['LEG', 10, 4]], day(-2));
    make('P2', 1);
    reopen('A');
    release('A');
    make('P3', 1);
    run();
    expect([costs().expected('A')!.material, ...['P1', 'P2', 'P3'].map((id) => report(id))]).toEqual(['12', '2', '3', '3']);
  });
  it('an order that was reopened before the first run goes by what it needs now and by the quantity of its Release', () => {
    received('R', [['LEG', 100, 2]], day(-3));
    without('A', 'DESK', 4, byHand('LEG'));
    make('P', 2);
    reopen('A');
    done(change('A', ({ materials }) => ({ quantity: 8, materials: materials.map((one) => ({ ...one, quantity: 3 })) })));
    run();
    expect(costs().expected('A')!.toMake).toBe('4');
    expect(report('P')).toBe(String(Number(costs().expected('A')!.material) / 2));
  });
  it('a material without a value counts as nothing and is named, but not one that is known to cost nothing', () => {
    received('R', [['LEG', 10, 2], ['BOARD', 10, 0]], day(-3));
    without('A', 'DESK', 4, byHand('LEG', 'TOP', 'BOARD'));
    run();
    expect(costs().expected('A')).toMatchObject({ material: '8', withoutValue: ['TOP'] });
  });
  it('one whose last known cost tells none is named, for its only receipt was sent back', () => {
    bought('P', [['LEG', 10, { price: 2 }]]);
    done(receive([['P', 1, 10]], { id: 'R', date: T(-3) }));
    done(sendBack('R', [[1, 10]], { date: T(-2) }));
    without('A', 'DESK', 4, byHand('LEG'));
    run();
    expect(costs().expected('A')).toMatchObject({ material: '0', withoutValue: ['LEG'] });
  });
  it('one that misses a cost is named too, also where it has the average of the rest', () => {
    received('R', [['LEG', 10, 2], ['BOARD', 10]], day(-3));
    received('R2', [['LEG', 10]], day(-2));
    expect(missing()).toEqual(['BOARD', 'LEG']);
    without('A', 'DESK', 4, byHand('LEG', 'BOARD'));
    run();
    expect(costs().expected('A')).toMatchObject({ material: '8', withoutValue: ['LEG', 'BOARD'] });
  });
  it('what a report gets from it is marked *expected*, and what takes it back too, but nothing that a Finish adds', () => {
    received('R', [['LEG', 100, 2]], day(-5));
    without('A', 'DESK', 4, byHand('LEG'));
    run();
    issue('I', 'LEG', 6, -3);
    make('P', 4, -3);
    finish();
    run();
    const rows = () => costs().rows('A').map(({ date, expected, quantity, amount }) => [date, expected, quantity, amount]);
    expect(rows()).toEqual([[T(-3), true, '4', '8'], [T(), false, '0', '4']]);
    moveTo(T(2));
    reopen('A');
    release('A');
    reverse('P', 2);
    run();
    expect(valueRows('P').slice(0, 2)).toEqual([[T(-3), 'material, expected', '8'], [T(), 'material', '4']]);
    // It then comes in at the average of its day without it, which is nothing here.
    expect(valueRows('P').slice(2)).toEqual([[T(2), 'material, expected', '-8'], [T(2), 'material', '-4']]);
    expect(rows().slice(2)).toEqual([[T(2), true, '-4', '-8'], [T(2), false, '0', '-4']]);
  });
  it('a report that is reversed before the job has met it comes in at the average, also for the days before', () => {
    received('D', [['DESK', 2, 50]], day(-5));
    received('R', [['LEG', 10, 2]], day(-5));
    without('A', 'DESK', 4, byHand('LEG'));
    make('P', 4, -3);
    reverse('P', -1);
    run();
    expect(costs().rows('A')).toEqual([]);
    expect(valueRows('P')).toEqual([[T(-3), 'average', '200']]);
    expect([worth('P', T(-2)), worth('P'), worth('P reversed')]).toEqual([['200'], ['200'], ['-200']]);
  });
  it('of orders in a circle the one released first is worked out first, without what comes later', () => {
    received('R', [['LEG', 1, 3]], day(-3));
    // LEG of TOP and TOP of LEG. `B` is released first.
    done(model.making.save({ id: 'A', product: 'LEG', quantity: 1, from: 'MAIN', to: 'MAIN', bill: null, materials: byHand('TOP') }));
    without('B', 'TOP', 1, byHand('LEG'));
    release('A');
    make('PA', 1, 0, 'A');
    make('PB', 1, 0, 'B');
    run();
    // B: a LEG at 3.00. Then A: a TOP at 3.00, as B has made it.
    expect([costs().expected('B'), costs().expected('A')]).toMatchObject([{ material: '3', withoutValue: [] }, { material: '3', withoutValue: [] }]);
  });
  it('an order that is met again takes its turn too: what a later one of the circle has made since is not there', () => {
    received('R', [['TOP', 1, 3]], day(-3));
    // `B` makes LEG of TOP and is released first, `A` makes TOP of LEG.
    done(model.making.save({ id: 'A', product: 'TOP', quantity: 9, from: 'MAIN', to: 'MAIN', bill: null, materials: byHand('LEG') }));
    without('B', 'LEG', 1, byHand('TOP'));
    release('A');
    run();
    reopen('B');
    release('B');
    make('PA', 9, 0, 'A');
    run();
    expect(costs().expected('B')).toMatchObject({ material: '3' });
  });
  it.each([
    ['nothing of it has left', [], '150'],
    // 5 at 10.00, of which 4 have left, then 10 at 40.00: 410 / 11 each.
    ['some of what else there was has left', [[4, -2]], '186.36'],
    // All 5 and 2 of the report have left. What came since is all there is.
    ['more has left than there was', [[7, -2]], '200'],
  ] as const)('the averages are worked out without the reports that are not valued yet: %s', (_, left, material) => {
    received('R1', [['DESK', 5, 10]], day(-4));
    without('A', 'DESK', 5, byHand('DESK'));
    make('P', 5, -3);
    without('X', 'BOARD', 1, byHand('DESK'));
    for (const [quantity, on] of left) issue(`of ${quantity}`, 'DESK', quantity, on, 'X');
    received('R2', [['DESK', 10, 40]], day(-1));
    run();
    expect(costs().expected('A')!.material).toBe(material);
  });
  it('and where nothing else is left, the last known cost counts, and nothing where there is none', () => {
    received('R1', [['DESK', 5, 10]], day(-4));
    without('A', 'DESK', 5, byHand('DESK'));
    make('P', 5, -3);
    without('B', 'LEG', 5, byHand('LEG'));
    make('PB', 5, -3, 'B');
    without('X', 'BOARD', 1, byHand('DESK', 'LEG'));
    issue('I', 'DESK', 7, -2, 'X');
    issue('J', 'LEG', 2, -2, 'X');
    run();
    expect([costs().expected('A'), costs().expected('B')]).toMatchObject([{ material: '50', withoutValue: [] }, { material: '0', withoutValue: ['LEG'] }]);
  });
  it('a new Release and a new Finish that one run meets: first the amounts, then what the Finish does', () => {
    received('R', [['DESK', 5, 10], ['LEG', 5, 20]], day(-4));
    without('A', 'DESK', 5, byHand('DESK'));
    make('P', 5, -3);
    run();
    issue('I', 'LEG', 5, -2);
    finish();
    reopen('A');
    release('A');
    finish();
    run();
    // The 5 of its report are there at 50.00 still, and only then at the 100.00 that it has cost.
    expect(costs().expected('A')!.material).toBe('50');
    expect(report('P')).toBe('100');
  });
  it('EX-04-163 what a Finish does to an order that comes first, or has nothing else to do, is in the amounts of the next', () => {
    for (const isValued of [true, false]) {
      begin(true, { workOrderCosts: true });
      makingThings();
      received('R', [['LEG', 20, 20]], day(-4));
      without('A', 'DESK', 5, byHand('LEG'));
      if (isValued) run();
      make('P', 5, -3);
      if (isValued) run();
      issue('I', 'LEG', 10, -2);
      finish();
      without('B', 'TOP', 5, byHand('DESK'));
      run();
      // The 5 DESK are expected to cost 100.00 and have cost 200.00.
      expect(report('P')).toBe('200');
      expect(costs().expected('B')!.material).toBe('200');
    }
  });
  it('a Finish has its place among the orders of a run: after what the order used, before what needs its product', () => {
    for (const isFirst of [true, false]) {
      begin(true, { workOrderCosts: true });
      makingThings();
      for (const code of ['BOARD', 'ROD']) done(model.saveItem({ code, unit: 'piece', decimals: 0 }));
      received('R', [['LEG', 5, 10], ['ROD', 5, 20]], day(-4));
      const next = () => without('B', 'DESK', 5, byHand('TOP'));
      without('A', 'TOP', 5, byHand('LEG'));
      make('PA', 5, -3);
      run();
      expect(report('PA')).toBe('50');
      if (isFirst) next();
      without('C', 'BOARD', 5, byHand('ROD'));
      make('PC', 5, -2, 'C');
      issue('IA', 'BOARD', 5, -1);
      finish();
      if (!isFirst) next();
      run();
      expect(costs().expected('C')!.material).toBe('100');
      expect(costs().expected('B')!.material).toBe('100');
    }
  });
  it('a finished order that made nothing, or that nothing has changed for, closes no circle', () => {
    for (const makes of [0, 1]) {
      begin(true, { workOrderCosts: true });
      makingThings();
      for (const code of ['BOARD', 'ROD']) done(model.saveItem({ code, unit: 'piece', decimals: 0 }));
      received('R', [['DESK', 5, 10], ['ROD', 9, 1], ['BOARD', 5, 40]], day(-5));
      // C is the oldest and needs what B makes. F would lead from C back to B.
      without('C', 'DESK', 1, byHand('LEG'));
      without('F', 'TOP', 1, byHand('DESK'));
      if (makes) make('PF', 1, -4, 'F');
      else issue('IF', 'ROD', 1, -4, 'F');
      finish('F');
      run();
      reopen('C');
      release('C');
      without('B', 'LEG', 1, byHand('TOP'));
      received('R2', [['TOP', 1, 40]], day(-2));
      make('PB', 1, -1, 'B');
      run();
      expect(costs().expected('C')!.material).toBe(costs().expected('B')!.material);
      expect(costs().expected('B')!.material).not.toBe('0');
    }
  });
  it('what needs something from a circle comes after the whole circle', () => {
    without('D', 'LEG', 1, byHand('DESK'));
    without('A', 'DESK', 2, byHand('TOP'));
    without('B', 'TOP', 2, byHand('DESK'));
    received('R', [['DESK', 2, 10], ['TOP', 2, 40]], day(-4));
    make('PA', 2, -3);
    make('PB', 2, -3, 'B');
    issue('IA', 'TOP', 4, -2);
    finish();
    run();
    // A comes first, with 80.00. B follows: of the 4 DESK 2 cost 10.00 each and 2 cost 40.00 each. Only with what B made does A cost 130.00.
    expect(costs().expected('A')!.material).toBe('80');
    expect(costs().expected('B')!.material).toBe('50');
    expect(costs().expected('D')!.material).toBe('37.5');
  });
  it('what comes back of the pieces that left of a report without a value is left out too, after the others', () => {
    received('R', [['DESK', 3, 10]], day(-4));
    without('A', 'DESK', 2, byHand('DESK'));
    without('B', 'TOP', 5, byHand('DESK'));
    make('P', 2, -4);
    issue('I1', 'DESK', 5, -4, 'B');
    received('R2', [['DESK', 1, 50]], day(-3));
    back('K1', 'DESK', 3, -2, 'B');
    back('K2', 'DESK', 2, -1, 'B');
    run();
    // 50.00 and the 3 at 10.00: the last 2 are those of the report.
    expect(costs().expected('A')!.material).toBe('40');
  });
  it('rule 133: a return that takes from several lines of its day is the sum of its parts, each rounded by itself', () => {
    received('R', [['DESK', 30, '0.335']], day(-1));
    without('A', 'TOP', 5, byHand('DESK'));
    issue('I1', 'DESK', 1);
    issue('I2', 'DESK', 1);
    back('K', 'DESK', 2);
    run();
    expect([worth('I1'), worth('I2'), worth('K')]).toEqual([['-0.34'], ['-0.34'], ['0.68']]);
    expect(cost()).toBe('0');
  });
  it('rule 133: every item of a circle is touched when a report that was in it is reversed, also one that this does not move', () => {
    received('R', [['LEG', 2, 100], ['TOP', 2, 10]], day(-1));
    without('A', 'TOP', 1, byHand('LEG'));
    without('B', 'LEG', 1, byHand('TOP'));
    run();
    issue('IA', 'LEG', 1);
    make('PA', 1);
    issue('IB', 'TOP', 1, 0, 'B');
    make('PB', 1, 0, 'B');
    run();
    expect(model.costs.notValued()).toEqual([]);
    moveTo(T(3));
    reverse('PA', 2);
    expect([model.costs.notValued(T(1)), model.costs.notValued(T(2))]).toEqual([[], ['LEG', 'TOP']]);
    run();
    expect(model.costs.notValued()).toEqual([]);
  });
  it('a material of which nothing is needed misses no value', () => {
    without('A', 'DESK', 2, [{ item: 'LEG', quantity: 0, how: 'by hand' }, { item: 'TOP', quantity: 1, how: 'by hand' }]);
    run();
    expect(costs().expected('A')).toMatchObject({ material: '0', withoutValue: ['TOP'] });
  });
  it('what an order brings back is worth its share of what the order used, also where some of that left of a report that is not valued yet', () => {
    received('R', [['DESK', 11, 1]], day(-3));
    without('A', 'DESK', 2, byHand('DESK'));
    without('B', 'TOP', 12, byHand('DESK'));
    make('P', 1, -3);
    issue('I1', 'DESK', 11, -3, 'B');
    issue('I2', 'DESK', 1, -3, 'B');
    received('R2', [['DESK', 1, 5]], day(-2));
    back('K', 'DESK', 3, -1, 'B');
    run();
    // 5.00 and 3 at 1.00 each: the piece of the report neither adds to what the order had nor takes from it.
    expect(costs().expected('A')!.material).toBe('4');
  });
  it('what has left of a report that is not valued yet takes no value, on its day and later', () => {
    received('R1', [['DESK', 2, 200]], day(-3));
    without('A', 'DESK', 2, byHand('DESK'));
    issue('I', 'DESK', 2, -2);
    make('P', 2, -2);
    issued('S', [['DESK', 1]], day(-2));
    received('R2', [['DESK', 10, 130]], day(0));
    run();
    expect(costs().expected('A')!.material).toBe('260');
  });
  it('EX-04-162 an item of which nothing would be left without the report counts at its last known cost, that of its last day with an average', () => {
    received('R1', [['DESK', 1, 100]], day(-3));
    issued('S1', [['DESK', 1]], day(-3));
    received('R2', [['DESK', 2, 150]], day(0));
    without('A', 'DESK', 2, byHand('DESK'));
    make('P', 2);
    issued('S', [['DESK', 3]]);
    run();
    expect(costs().expected('A')!.material).toBe('300');
    expect(report('P')).toBe('300');
  });
  it.each([[-1, '65'], [0, '100']])('what a finished order used of another on day %i, whose first report is of day 0, bears on their turns', (used, material) => {
    received('R', [['LEG', 1, 30], ['DESK', 1, 100]], day(-3));
    without('A', 'LEG', 1, byHand('DESK'));
    without('B', 'DESK', 1, byHand('TOP'));
    issue('I', 'LEG', 1, used, 'B');
    make('PA', 1);
    make('PB', 1, 0, 'B');
    finish('B');
    run();
    // Used before, B needs nothing of A and comes first: its DESK is worth the LEG of 30. In a circle A, released first, does, as if B had made nothing.
    expect(costs().expected('A')!.material).toBe(material);
  });
  describe('goods that a customer brings back', () => {
    const four = () => received('R', [['DESK', 4, 10]], day(-3));
    /** Delivered on day 0. */
    const delivered = (quantity: number) => {
      sold('N', [['DESK', quantity]]);
      done(deliver([['N', 1, quantity]], { id: 'D', ...day(0) }));
    };
    const backs = (id: string, quantity: number, n: number) => done(sendBack('D', [[1, quantity]], { id, ...day(n) }));
    const undo = (id: string, n: number) => done(model.reverseDocument(id, `${id} reversed`, day(n)));
    it('and that is reversed the same day: it has brought nothing back', () => {
      without('A', 'DESK', 2, byHand('DESK'));
      make('P', 2);
      delivered(2);
      moveTo(T(1));
      backs('B', 1, 1);
      undo('B', 1);
      received('N1', [['DESK', 2, 24]], day(1));
      run();
      expect(costs().expected('A')!.material).toBe('48');
    });
    it('and that is reversed the day they left, beside a conversion', () => {
      four();
      done(model.saveItem({ code: 'PEG', unit: 'piece', decimals: 0 }));
      received('R2', [['PEG', 2, 1]], day(-3));
      without('A', 'DESK', 10, byHand('DESK', 'PEG'));
      make('P', 10);
      converted('C', [['DESK', 2]], [['PEG', 2]]);
      delivered(6);
      backs('B', 5, 0);
      undo('B', 0);
      run();
      expect(costs().expected('A')!.material).toBe('155');
    });
    it('and that is reversed later: the next one brings the same goods', () => {
      four();
      without('A', 'DESK', 10, byHand('DESK'));
      make('P', 10);
      issued('X', [['DESK', 3]], day(0));
      delivered(5);
      moveTo(T(1));
      backs('B', 1, 1);
      moveTo(T(2));
      undo('B', 2);
      moveTo(T(3));
      backs('B2', 1, 3);
      received('N1', [['DESK', 1, 24]], day(3));
      run();
      expect(costs().expected('A')!.material).toBe('170');
    });
    it('and that is reversed later, all of it of what is left out', () => {
      without('A', 'DESK', 7, byHand('DESK'));
      make('P', 1);
      delivered(1);
      moveTo(T(1));
      backs('B', 1, 1);
      moveTo(T(2));
      undo('B', 2);
      moveTo(T(3));
      backs('B2', 1, 3);
      received('N1', [['DESK', 1, 24]], day(3));
      run();
      expect(costs().expected('A')!.material).toBe('168');
    });
  });
  it('what the order itself has made is not in its amounts', () => {
    received('R', [['DESK', 1, 90]], day(-3));
    without('A', 'DESK', 4, byHand('DESK'), { operations: [{ number: 10, name: 'Make', workCenter: 'BENCH', minutes: 50, reported: true }] });
    make('P', 2);
    run();
    expect(costs().expected('A')).toMatchObject({ material: '360', work: '120' });
    expect(report('P')).toBe('240');
    expect(left()).toEqual({ quantity: '3', value: '330' });
  });
});

describe('rule 131: Finish', () => {
  beforeEach(() => {
    received('R', [['LEG', 100, 2]], day(-5));
    without('A', 'DESK', 4, byHand('LEG'));
    run();
    issue('I', 'LEG', 6, -3);
    make('P', 4, -3);
    run();
  });
  it('is dated the day of Finish, and what has left since goes with it', () => {
    issued('S', [['DESK', 1]], day(-2));
    run();
    expect([worth('P'), worth('S')]).toEqual([['8'], ['-2']]);
    finish();
    run();
    expect([worth('P', T(-1)), worth('P'), worth('S', T(-1)), worth('S')]).toEqual([['8'], ['12'], ['-2'], ['-3']]);
    expect(valueRows('P')).toEqual([[T(-3), 'material, expected', '8'], [T(), 'material', '4']]);
  });
  it('stays while the order is reopened, whatever its material costs then, until the next Finish', () => {
    finish();
    run();
    reopen('A');
    done(setCost('E', 'R', 5));
    run();
    expect([report('P'), cost()]).toEqual(['12', '30']);
    expect(costs().inProgress()).toMatchObject({ A: { together: '18' } });
    finish();
    run();
    expect(report('P')).toBe('30');
  });
  it('a Finish that a Reopen took back before the job ran has done nothing', () => {
    finish();
    reopen('A');
    run();
    expect(report('P')).toBe('8');
  });
  it('a cost that changes later is brought to what was made with the day of the change', () => {
    finish();
    run();
    moveTo(T(3));
    done(setCost('E', 'R', 5, day(2)));
    run();
    expect([report('P', 0), report('P', 1), report('P', 2)]).toEqual(['12', '12', '30']);
    expect(costs().rows('A').map(({ date, amount }) => [date, amount])).toEqual([[T(-3), '8'], [T(), '4'], [T(2), '18']]);
  });
});

describe('rule 131: an order that used what it had made', () => {
  beforeEach(() => received('R', [['LEG', 10, 2], ['DESK', 4, 10]], day(-9)));
  /** LEG into DESK by A, and what of it comes round into LEG. */
  const first = () => {
    without('A', 'DESK', 4, byHand('LEG', 'DESK', 'TOP'));
    run();
    issue('I', 'LEG', 2, -6);
    make('P', 2, -6);
  };
  const isLeftOut = () => {
    finish();
    run();
    return Object.keys(costs().notSettled());
  };
  const again = () => {
    reopen('A');
    release('A');
  };
  it('on the same day it is settled, on a later one it is not', () => {
    first();
    issue('same', 'DESK', 1, -6);
    expect(isLeftOut()).toEqual([]);
    reopen('A');
    release('A');
    issue('later', 'DESK', 1, -5);
    expect(isLeftOut()).toEqual(['A']);
  });
  it.each(['reversed', 'brought back', 'brought back in part'])('a use that is %s', (how) => {
    first();
    issue('later', 'DESK', 2, -5);
    if (how === 'reversed') reverse('later', -4);
    else back('B', 'DESK', how === 'brought back' ? 2 : 1, -4);
    expect(isLeftOut()).toEqual(how === 'brought back in part' ? ['A'] : []);
  });
  it('a use counts until all of the item is brought back that the order took, on its first day too', () => {
    first();
    issue('same', 'DESK', 2, -6);
    issue('later', 'DESK', 2, -5);
    back('B1', 'DESK', 2, -4);
    expect(isLeftOut()).toEqual(['A']);
    again();
    back('B2', 'DESK', 2, -3);
    expect(isLeftOut()).toEqual([]);
    again();
    reverse('B2', -1);
    expect(isLeftOut()).toEqual(['A']);
  });
  it('and does not come back with what is used after that', () => {
    first();
    issue('later', 'DESK', 2, -5);
    back('B', 'DESK', 2, -4);
    issue('once more', 'DESK', 1, -3);
    expect(isLeftOut()).toEqual(['A']);
    again();
    reverse('once more', -3);
    expect(isLeftOut()).toEqual([]);
  });
  it('nor does one that was undone on its own day count, also not with another line of the day', () => {
    first();
    issue('later', 'DESK', 2, -5);
    back('B', 'DESK', 2, -5);
    expect(isLeftOut()).toEqual([]);
  });
  it('one that is settled is not any more from the day on which what it made comes round', () => {
    first();
    without('B', 'TOP', 2, byHand('DESK'));
    run();
    make('PB', 2, -6, 'B');
    issue('I2', 'TOP', 1, -4);
    run();
    const before = report('P');
    expect(isLeftOut()).toEqual([]);
    expect(report('P')).not.toBe(before);
    moveTo(T(1));
    issue('IB', 'DESK', 1, 1, 'B');
    run();
    expect(report('P', 1)).toBe(before);
    expect(report('P', 0)).toBe(cost('A', 0));
    expect(Object.keys(costs().notSettled())).toEqual(['A']);
  });
  it.each([true, false])('over another order, which may use it later than this one uses what that made: %s', (isUsed) => {
    first();
    without('B', 'TOP', 2, byHand('DESK'));
    run();
    make('PB', 2, -6, 'B');
    issue('I2', 'TOP', 1, -4);
    if (isUsed) issue('IB', 'DESK', 1, -2, 'B');
    expect(isLeftOut()).toEqual(isUsed ? ['A'] : []);
  });
  it('what the Finish before gave its reports is taken back on the day of the next one', () => {
    first();
    finish();
    run();
    moveTo(T(1));
    again();
    issue('later', 'DESK', 1, -5);
    expect(isLeftOut()).toEqual(['A']);
    expect([report('P', -1), report('P', 0), report('P', 1)]).toEqual(['24', '4', '24']);
  });
  it('over what another order made before it used that, too', () => {
    first();
    without('B', 'TOP', 2, byHand('DESK'));
    run();
    make('PB', 2, -7, 'B');
    issue('IB', 'DESK', 1, -5, 'B');
    issue('I2', 'TOP', 1, -4);
    expect(isLeftOut()).toEqual(['A']);
  });
  it('and back over that to an order which was settled before', () => {
    first();
    without('B', 'TOP', 2, byHand('DESK'));
    run();
    make('PB', 2, -7, 'B');
    issue('IB', 'DESK', 1, -6, 'B');
    finish('B');
    run();
    // B used the DESK of A on a later day than its report, but A has used nothing of B.
    expect(Object.keys(costs().notSettled())).toEqual([]);
    issue('I2', 'TOP', 1, -6);
    run();
    expect(Object.keys(costs().notSettled())).toEqual(['B']);
  });
  it('over a conversion', () => {
    first();
    converted('C', [['DESK', 1]], [['TOP', 1]], day(-5));
    issue('I2', 'TOP', 1, -4);
    expect(isLeftOut()).toEqual(['A']);
  });
  it('two orders that use what the other made, on several days, come to an end', () => {
    first();
    without('B', 'TOP', 4, byHand('DESK'));
    run();
    issue('IB', 'DESK', 2, -5, 'B');
    make('PB', 2, -5, 'B');
    issue('I2', 'TOP', 2, -4);
    make('P2', 2, -4);
    issue('IB2', 'DESK', 2, -3, 'B');
    finish('B');
    expect(isLeftOut().sort()).toEqual(['A', 'B']);
  });
});

describe('rule 133: circles', () => {
  beforeEach(() => received('D', [['DESK', 4, 25]], day(-1)));
  it('two orders that make of each other what they use, on one day', () => {
    without('A', 'TOP', 4, byHand('DESK'));
    without('B', 'DESK', 4, byHand('TOP'));
    run();
    issue('IA', 'DESK', 4);
    make('PA', 4);
    issue('IB', 'TOP', 4, 0, 'B');
    make('PB', 4, 0, 'B');
    finish();
    finish('B');
    run();
    // There was no TOP the day before, so B gets them at nothing, and what A put into them is taken off.
    expect([worth('IA'), worth('PA'), worth('IB'), worth('PB')]).toEqual([['-100'], ['100'], ['-100'], ['0']]);
    expect(costs().takenOff().map(({ document, amount }) => [document, amount])).toEqual([['IB', '-100']]);
    expect(costs().atZero().map(({ document, quantity }) => [document, quantity])).toEqual([['IB', '4']]);
    expect(left()).toEqual({ quantity: '4', value: '0' });
  });
  it('what an order outside the circle uses of its items leaves at the average of the day', () => {
    without('A', 'DESK', 9, byHand('DESK'));
    without('B', 'TOP', 9, byHand('DESK'));
    run();
    issue('I', 'DESK', 2);
    make('P', 2);
    received('D2', [['DESK', 4, 75]], day(0));
    issue('IB', 'DESK', 2, 0, 'B');
    make('PB', 2, 0, 'B');
    run();
    expect([worth('I'), worth('IB')]).toEqual([['-50'], ['-100']]);
  });
  it('what was used in a circle and reversed later has no part in what a return brings back', () => {
    without('A', 'DESK', 9, byHand('DESK'));
    run();
    issue('I', 'DESK', 2);
    make('P', 1);
    moveTo(T(3));
    reverse('I', 1);
    received('D2', [['DESK', 6, 100]], day(1));
    issue('I2', 'DESK', 2, 1);
    back('B', 'DESK', 2, 2);
    run();
    expect([worth('I2'), worth('B')]).toEqual([['-131.82'], ['131.82']]);
  });
  it('what comes back in a circle beyond what was used that day comes from the days before', () => {
    received('R1', [['DESK', 20, 2]], day(-1));
    without('A', 'DESK', 10, byHand('DESK'));
    run();
    issue('I1', 'DESK', 6, -1);
    received('R2', [['DESK', 17, 4]], day(0));
    issue('I2', 'DESK', 4);
    make('P', 1);
    back('B', 'DESK', 7);
    run();
    // With the 4 at 25.00 the 24 of yesterday are worth 5.83 each: 18 at 105.00, 17 at 68.00, 3 back at 17.50 and 1 made at 5.83 are 39 at 196.33.
    // The other 4 go both ways at that average.
    expect([worth('P'), worth('I2'), worth('B')]).toEqual([['5.83'], ['-20.14'], ['37.64']]);
  });
  it('no circle without good pieces, and none any more from the day the report is reversed', () => {
    without('A', 'DESK', 9, byHand('DESK'));
    run();
    issue('I', 'DESK', 4);
    received('D2', [['DESK', 4, 75]], day(0));
    done(did('A', 10, 0, 1, { id: 'scrap', minutes: 0, ...day(0) }));
    run();
    expect(worth('I')).toEqual(['-200']);
    make('P', 1);
    run();
    expect(worth('I')).toEqual(['-100']);
    moveTo(T(1));
    reverse('P', 1);
    run();
    expect([worth('I', T()), worth('I')]).toEqual([['-100'], ['-200']]);
  });
  it('what comes back on a later day has its share of what the order was charged, and not of what was taken off', () => {
    without('A', 'DESK', 2, byHand('DESK'));
    run();
    issue('I', 'DESK', 4);
    make('P', 2);
    issue('I2', 'DESK', 2);
    finish();
    run();
    expect(costs().beside().takenOff).toBe('100');
    moveTo(T(1));
    reopen('A');
    release('A');
    back('B', 'DESK', 3, 1);
    run();
    expect(worth('B')).toEqual(['50']);
    expect(costs().beside().takenOff).toBe('100');
  });
  it('an item that others receive at the average on that day finds nothing there, and comes in at its last known cost', () => {
    without('A', 'DESK', 4, byHand('DESK'));
    run();
    issue('I', 'DESK', 4);
    done(model.save({ id: 'F', type: 'receipt', reason: 'found', to: 'MAIN', note: 'Behind the door', lines: [{ item: 'DESK', quantity: 2 }] }));
    done(model.post('F'));
    make('P', 1);
    run();
    expect(worth('F')).toEqual(['50']);
  });
});

describe('rule 133: which items a posting touches', () => {
  /** A makes 2 TOP of 2 LEG in two reports, all on T. */
  const setUp = () => {
    received('R', [['LEG', 4, 100], ['TOP', 4, 10]], day(-1));
    without('A', 'TOP', 2, byHand('LEG'));
    without('B', 'LEG', 1, byHand('TOP'));
    issue('IA', 'LEG', 2);
    make('PA1', 1);
    make('PA2', 1);
    issue('IB', 'TOP', 1, 0, 'B');
  };
  const waiting = (n: number) => model.costs.notValued(T(n));
  it('one of two reports is reversed: the circle goes on, and all of it waits', () => {
    setUp();
    make('PB', 1, 0, 'B');
    run();
    moveTo(T(2));
    reverse('PA2', 2);
    expect([waiting(1), waiting(2)]).toEqual([[], ['LEG', 'TOP']]);
    run();
    expect(waiting(2)).toEqual([]);
  });
  it('a report comes after the run and is reversed before the next: the circle that there was in between', () => {
    setUp();
    run();
    make('PB', 1, 0, 'B');
    moveTo(T(2));
    reverse('PB', 2);
    expect([waiting(-1), waiting(1), waiting(2)]).toEqual([[], ['LEG', 'TOP'], ['LEG', 'TOP']]);
  });
  it('a report of an order outside the circle is reversed: only its own item waits', () => {
    received('Q', [['BOARD', 4, 5]], day(-1));
    setUp();
    make('PB', 1, 0, 'B');
    without('C', 'TOP', 1, byHand('BOARD'));
    issue('IC', 'BOARD', 1, 0, 'C');
    make('PC', 1, 0, 'C');
    run();
    moveTo(T(2));
    reverse('PC', 2);
    expect([waiting(1), waiting(2)]).toEqual([[], ['TOP']]);
  });
  it('a return ends the circle, and one that was reversed later counts by the day looked at', () => {
    received('R', [['LEG', 4, 100], ['TOP', 4, 10]], day(-1));
    without('A', 'TOP', 1, byHand('LEG'));
    without('B', 'LEG', 2, byHand('TOP'));
    issue('IA', 'LEG', 1);
    make('PA', 1);
    issue('IB', 'TOP', 2, 0, 'B');
    make('PB1', 1, 0, 'B');
    run();
    back('BA', 'LEG', 1);
    expect(waiting(0)).toEqual(['LEG', 'TOP']);
    moveTo(T(2));
    reverse('BA', 2);
    reverse('PB1', 2);
    run();
    // Through T the 1 LEG is back with A, and nothing goes round. From T+2 on it is not.
    make('PB2', 1, 0, 'B');
    expect([waiting(0), waiting(1), waiting(2)]).toEqual([['LEG'], ['LEG'], ['LEG', 'TOP']]);
  });
  it('a posting that brings a circle about touches also an item that it does not move', () => {
    received('R', [['LEG', 4, 100], ['TOP', 4, 10], ['DESK', 4, 50]], day(-1));
    without('A', 'TOP', 1, byHand('LEG'));
    without('B', 'DESK', 1, byHand('TOP'));
    without('C', 'LEG', 1, byHand('DESK'));
    for (const [id, item] of [['A', 'LEG'], ['B', 'TOP'], ['C', 'DESK']]) issue(`I${id}`, item, 1, 0, id);
    for (const id of ['A', 'B']) make(`P${id}`, 1, 0, id);
    run();
    make('PC', 1, 0, 'C');
    expect(waiting(0)).toEqual(['DESK', 'LEG', 'TOP']);
  });
});

describe('rule 133: what is undone on its own day', () => {
  /** The order `P` of 4 DESK at 25.00, of which 2 go back to the supplier on T−1, and 4 at 5.00. The job runs before that: a DESK is expected to cost 15.00. */
  const setUp = () => {
    bought('P', [['DESK', 9, { price: 25 }], ['DESK', 9, { price: 40 }]]);
    done(receive([['P', 1, 4]], { id: 'D', ...day(-2) }));
    received('E', [['DESK', 4, 5]], day(-2));
    without('A', 'DESK', 9, byHand('DESK'));
    run();
  };
  const goBack = (id: string, of: string, quantity: number, n: number) => done(sendBack(of, [[1, quantity]], { id, ...day(n) }));
  it('a receipt of which some goes back on its day and some later, in a circle', () => {
    setUp();
    issue('I', 'DESK', 2, -1);
    make('M', 1, -1);
    done(receive([['P', 2, 5]], { id: 'R', ...day(-1) }));
    goBack('today', 'R', 2, -1);
    goBack('later', 'R', 2, 0);
    goBack('D back', 'D', 2, -1);
    run();
    // T−2: 2 at 25.00, 4 at 5.00, and 2 that go back at the average, 23.33. T−1: 2 are used, 23.33; 1 made at 15.00, 1 kept at 40.00, and 2 that go
    // back later come in at 125.00 ÷ 8, 31.25. Then the 2 of T−2 leave, and the 2 of today are worth the average of the 8 at 132.92.
    expect([worth('I'), worth('D back'), worth('today'), worth('later')]).toEqual([['-23.33'], ['-23.33'], ['-33.23'], ['-31.25']]);
    expect(worth('R')).toEqual(['104.48']);
    const { row } = model.ledger().find(({ document }) => document === 'today')!;
    expect(model.costs.wentBack().find((one) => one.row === row)).toMatchObject({ cameInAt: '33.23', leftAt: '33.23' });
  });
  it('rules 77 and 78: two returns of one receipt line on its day share one amount', () => {
    setUp();
    issue('I', 'DESK', 2, -1);
    make('M', 1, -1);
    done(receive([['P', 2, 5]], { id: 'R', ...day(-1) }));
    goBack('one', 'R', 1, -1);
    goBack('other', 'R', 1, -1);
    goBack('later', 'R', 2, 0);
    goBack('D back', 'D', 2, -1);
    run();
    // As before: 2 at 132.92 ÷ 8 are 33.23, and not twice 16.62.
    expect([worth('one'), worth('other'), worth('later'), worth('R')]).toEqual([['-16.62'], ['-16.61'], ['-31.25'], ['104.48']]);
  });
  it('without a circle only what an order used and got back is worth the same both ways', () => {
    setUp();
    issue('I', 'DESK', 2, -1);
    reverse('I', -1);
    make('M', 1, -1);
    received('X', [['DESK', 3, 100]], day(-1));
    done(model.reverse('X', 'X reversed', day(-1)));
    goBack('D back', 'D', 2, -1);
    run();
    // 9 are worth 108.33 without X, which so comes in at 36.11. 7 at 85.00 are left when it and the 2 of T−2 are gone.
    expect([worth('X'), worth('X reversed'), worth('I'), worth('I reversed')]).toEqual([['36.11'], ['-36.11'], ['-24.29'], ['24.29']]);
  });
  it('nothing where the orders took the last of it, whatever it had cost before', () => {
    received('D', [['DESK', 4, 25]], day(-1));
    without('A', 'DESK', 9, byHand('DESK'));
    run();
    issued('S', [['DESK', 1]]);
    done(model.reverse('S', 'S reversed'));
    issue('I', 'DESK', 4);
    make('P', 2);
    issue('I2', 'DESK', 2);
    run();
    expect([worth('S'), worth('S reversed')]).toEqual([['0'], ['0']]);
    expect(costs().beside().takenOff).toBe('50');
  });
  it('EX-04-131 in the same way: 4 of today and 3 of yesterday come back, on one line or on two', () => {
    for (const parts of [[7], [5, 2]]) {
      begin(true, { workOrderCosts: true });
      makingThings();
      received('R1', [['LEG', 20, 2]], day(-1));
      without('A', 'DESK', 10, [{ item: 'LEG', quantity: 5, how: 'by hand' }]);
      issue('I1', 'LEG', 6, -1);
      received('R2', [['LEG', 17, 4]], day(0));
      issue('I2', 'LEG', 4);
      parts.forEach((quantity, at) => back(`B${at}`, 'LEG', quantity));
      run();
      expect(parts.flatMap((_, at) => worth(`B${at}`))).toEqual(parts.length === 1 ? ['18'] : ['14', '4']);
      expect(left('LEG')).toEqual({ quantity: '34', value: '102' });
      expect(cost()).toBe('6');
    }
  });
});

describe('rule 132: what stands beside the losses', () => {
  it('a reversed return that takes the last goods with it leaves a difference that is in the cost of no order', () => {
    received('R1', [['LEG', 10, 2]], day(-9));
    without('A', 'DESK', 10, byHand('LEG'));
    issue('I', 'LEG', 10, -9);
    back('B', 'LEG', 5, -7);
    received('R2', [['LEG', 10, 10]], day(-6));
    issued('O', [['LEG', 10]], day(-5));
    reverse('B', -4);
    run();
    expect([worth('B'), worth('B reversed'), [cost()]]).toEqual([['10'], ['-36.67'], ['20']]);
    expect(costs().beside()).toEqual({ returns: '26.67', reports: '0', takenOff: '0' });
  });
  it('and so does a report that is reversed when most of what was there has left at another average', () => {
    received('R1', [['LEG', 10, 2]], day(-9));
    without('A', 'DESK', 10, byHand('LEG'));
    run();
    make('P', 5, -7);
    received('R2', [['DESK', 10, 10]], day(-6));
    issued('O', [['DESK', 10]], day(-5));
    reverse('P', -4);
    run();
    // P comes in at nothing: nothing else was there on its day. 100.00 for 15 then, of which 5 were left and went back.
    expect([worth('P'), worth('O'), worth('P reversed')]).toEqual([['0'], ['-66.67'], ['-33.33']]);
    expect(costs().beside()).toEqual({ returns: '0', reports: '33.33', takenOff: '0' });
    expect(cost()).toBe('0');
  });
});

describe('what a second look at rules 129 to 133 found', () => {
  const holds = (n = 0) => [...brokenCosts(costBooksOf(model)), ...brokenProductCosts(model, T(n))];
  it('rule 74: in a circle too, a return to a supplier that is reversed later takes nothing off its receipt', () => {
    received('E', [['DESK', 4, 25]], day(-3));
    bought('P', [['DESK', 10, { price: 40 }]]);
    without('A', 'DESK', 9, byHand('DESK'));
    run();
    issue('I', 'DESK', 2, -1);
    make('M', 1, -1);
    done(receive([['P', 1, 10]], { id: 'R', ...day(-1) }));
    done(sendBack('R', [[1, 4]], { id: 'S', ...day(-1) }));
    done(model.reverseDocument('S', 'S reversed', day(0)));
    run();
    expect([left(), worth('R'), holds()]).toEqual([{ quantity: '13', value: '475' }, ['400'], []]);
  });
  it('rule 131: the lists of the days before a Reopen keep an order that was not settled', () => {
    received('D', [['DESK', 4, 25]], day(-9));
    without('A', 'DESK', 9, byHand('DESK'));
    run();
    make('P', 2, -2);
    issue('I', 'DESK', 3, -1);
    finish();
    run();
    expect(costs().notSettled(T(0)).A?.together).toBe('25');
    moveTo(T(2));
    reopen('A');
    run();
    expect([costs().notSettled(T(1)).A?.together, costs().inProgress(T(1)), costs().notSettled(T(2)), costs().inProgress(T(2)).A?.together]).toEqual(['25', {}, {}, '25']);
  });
  it('rule 132: and one that made nothing stays a loss on them', () => {
    received('L', [['LEG', 4, 25]], day(-9));
    without('A', 'DESK', 9, byHand('LEG'));
    issue('I', 'LEG', 3);
    finish();
    run();
    moveTo(T(2));
    reopen('A');
    run();
    expect([costs().losses(T(1)).A?.together, costs().inProgress(T(1)), costs().losses(T(2)), costs().inProgress(T(2)).A?.together]).toEqual(['75', {}, {}, '75']);
  });
  it('rule 130: a report that was reversed before a run met it is in work in progress on the days before', () => {
    received('D', [['DESK', 4, 25]], day(-9));
    without('A', 'DESK', 9, byHand('LEG'));
    run();
    make('P', 2, -2);
    reverse('P');
    run();
    expect([worth('P', T(-2)), costs().output('A', T(-2)).together, costs().inProgress(T(-2)).A?.together, holds(-2)]).toEqual([['50'], '50', '-50', []]);
  });
  it('rule 130: the average is that of the day on which the amounts are worked out, also when nothing moves on it', () => {
    received('L', [['LEG', 3, 0]], day(-5));
    done(setCost('C', 'L', '0.33333', day(-5)));
    issued('U', [['LEG', 1]], day(-1));
    expect(left('LEG')).toEqual({ quantity: '2', value: '0.67' });
    without('A', 'DESK', 300, byHand('LEG'));
    run();
    expect(costs().expected('A')?.material).toBe('100.5');
  });
  it('rule 78: what the orders have taken to the last piece has no average on that day', () => {
    received('D', [['DESK', 4, 25]], day(-1));
    without('A', 'DESK', 2, byHand('DESK'));
    run();
    issue('I', 'DESK', 4);
    make('P', 2);
    issue('I2', 'DESK', 2);
    run();
    moveTo(T(1));
    done(move('receipt', [['DESK', 1]], { id: 'F', reason: 'found', ...day(1) }));
    run();
    expect(worth('F')).toEqual(['25']);
  });
  it('rule 130: when the first order of a circle is taken out, the rest is sorted anew', () => {
    received('L', [['LEG', 10, 2]], day(-5));
    without('A', 'DESK', 1, byHand('LEG'));
    without('B', 'LEG', 1, byHand('TOP'));
    without('C', 'TOP', 1, byHand('DESK'));
    for (const order of ['A', 'B', 'C']) make(`P${order}`, 1, 0, order);
    run();
    expect(['A', 'C', 'B'].map((order) => costs().expected(order)!.material)).toEqual(['2', '2', '2']);
  });
  it('rule 130: a material of which nothing is required puts no order first, nor does what an unfinished order used', () => {
    received('L', [['TOP', 10, 2], ['LEG', 10, 1]], day(-5));
    without('B', 'LEG', 1, byHand('DESK'));
    without('A', 'DESK', 1, [...byHand('TOP'), { item: 'LEG', quantity: 0, how: 'by hand' }]);
    issue('X', 'LEG', 1, -1);
    make('PA', 1);
    run();
    expect(costs().expected('B')!.material).toBe('2');
  });
});

describe('rule 130: which orders have a turn in a run', () => {
  const material = (order: string) => costs().expected(order)!.material;
  const things = () => { for (const code of ['BOARD', 'ROD']) done(model.saveItem({ code, unit: 'piece', decimals: 0 })); };
  it('an order that used the product before anything of it was made, or of which only new amounts are worked out, has no turn', () => {
    received('R', [['DESK', 5, 10]], day(-5));
    without('C', 'DESK', 1, byHand('LEG'));
    without('F', 'TOP', 1, byHand('DESK'));
    issue('IF', 'DESK', 1, -4, 'F');
    make('PF', 1, -4, 'F');
    finish('F');
    run();
    reopen('C');
    release('C');
    without('B', 'LEG', 1, byHand('TOP'));
    received('R2', [['TOP', 1, 40]], day(-2));
    make('PB', 1, -1, 'B');
    run();
    expect([material('C'), material('B')]).toEqual(['25', '25']);
  });
  it('one whose cost has changed has a turn', () => {
    things();
    received('R', [['ROD', 5, 10]], day(-5));
    without('C', 'DESK', 1, byHand('LEG'));
    without('F', 'TOP', 1, byHand('DESK'));
    issue('IF', 'ROD', 1, -4, 'F');
    make('PF', 1, -4, 'F');
    finish('F');
    run();
    reopen('C');
    release('C');
    without('B', 'LEG', 1, byHand('TOP'));
    received('R2', [['TOP', 1, 40]], day(-2));
    done(setCost('SC', 'R', '30', day(-5)));
    make('PB', 1, -1, 'B');
    run();
    expect([material('C'), report('PF'), material('B')]).toEqual(['0', '30', '35']);
  });
  it('and one with a new Finish, also when that changes no amount', () => {
    received('R', [['DESK', 5, 10]], day(-5));
    without('C', 'DESK', 1, byHand('LEG'));
    without('F', 'TOP', 1, byHand('DESK'));
    issue('IF', 'DESK', 1, -4, 'F');
    make('PF', 1, -4, 'F');
    run();
    finish('F');
    reopen('C');
    release('C');
    without('B', 'LEG', 1, byHand('TOP'));
    received('R2', [['TOP', 1, 40]], day(-2));
    make('PB', 1, -1, 'B');
    run();
    expect([material('C'), report('PF'), material('B')]).toEqual(['0', '10', '25']);
  });
  it('one that is settled anew because of this run comes before what needs its product', () => {
    things();
    received('R', [['DESK', 1, 10], ['ROD', 1, 30]], day(-5));
    without('F', 'TOP', 1, byHand('DESK'));
    issue('IF', 'DESK', 1, -1, 'F');
    make('PF', 1, -1, 'F');
    finish('F');
    run();
    without('B', 'LEG', 1, byHand('TOP'));
    without('C', 'DESK', 1, byHand('ROD'));
    make('PC', 1, -2, 'C');
    run();
    expect([material('C'), report('PF'), material('B')]).toEqual(['30', '20', '20']);
  });
  it('a new Finish of one that made nothing gives no turn', () => {
    things();
    received('R', [['DESK', 5, 10], ['ROD', 9, 1]], day(-5));
    without('C', 'DESK', 1, byHand('LEG'));
    without('F', 'TOP', 1, byHand('DESK'));
    issue('IF', 'ROD', 1, -4, 'F');
    run();
    finish('F');
    reopen('C');
    release('C');
    without('B', 'LEG', 1, byHand('TOP'));
    received('R2', [['TOP', 1, 40]], day(-2));
    make('PB', 1, -1, 'B');
    run();
    expect([material('C'), material('B')]).toEqual(['40', '40']);
  });
  it('rule 132: two Reopens keep both losses', () => {
    received('L', [['LEG', 4, 25]], day(-9));
    without('A', 'DESK', 9, byHand('LEG'));
    issue('I', 'LEG', 1);
    finish();
    run();
    moveTo(T(2));
    reopen('A');
    release('A');
    issue('I2', 'LEG', 1, 1);
    run();
    moveTo(T(3));
    finish();
    run();
    moveTo(T(5));
    reopen('A');
    run();
    expect([0, 1, 2, 3, 4, 5].map((n) => costs().losses(T(n)).A?.together)).toEqual(['25', '50', undefined, '50', '50', undefined]);
  });
  it('the average of a day on which something leaves is that before it', () => {
    received('L', [['LEG', 3, 0]], day(-5));
    done(setCost('SC', 'L', '0.33333', day(-5)));
    issued('U', [['LEG', 1]], day(0));
    without('A', 'DESK', 300, byHand('LEG'));
    run();
    expect(material('A')).toBe('100');
  });
  it('nor does an order that is only released again give one to who used what it made before', () => {
    received('R', [['LEG', 1, 10]], day(-9));
    without('C', 'DESK', 2, byHand('LEG'));
    run();
    issued('LL', [['LEG', 1]], day(-7));
    make('PC', 1, -5, 'C');
    without('F', 'TOP', 1, byHand('DESK'));
    issue('IF', 'DESK', 1, -4, 'F');
    make('PF', 1, -4, 'F');
    finish('F');
    run();
    reopen('C');
    release('C');
    without('B', 'LEG', 1, byHand('TOP'));
    received('R2', [['TOP', 1, 40]], day(-2));
    make('PB', 1, -1, 'B');
    run();
    expect([report('PC'), report('PF'), material('B'), material('C')]).toEqual(['10', '10', '25', '50']);
  });
  it('an order that is not finished gives one only to who used its product from the day of a report that is new', () => {
    received('R', [['DESK', 5, 10], ['LEG', 5, 10]], day(-9));
    without('C', 'DESK', 2, byHand('LEG'));
    make('PC', 1, -5, 'C');
    without('F', 'TOP', 1, byHand('DESK'));
    issue('IF', 'DESK', 1, -4, 'F');
    make('PF', 1, -4, 'F');
    finish('F');
    run();
    make('PC2', 1, 0, 'C');
    reopen('C');
    release('C');
    without('B', 'LEG', 1, byHand('TOP'));
    received('R2', [['TOP', 1, 40]], day(-2));
    make('PB', 1, -1, 'B');
    run();
    // F is in no circle, so B comes first: (10 + 40) ÷ 2, and C needs 2 LEG at (50 + 25) ÷ 6.
    expect([material('B'), material('C')]).toEqual(['25', '25']);
  });
});

describe('rule 130: whose product a report changes', () => {
  /** B is made of a TOP bought for 40 and of what F has made, so its material says what F is worth when B has its turn. */
  const B = () => {
    without('B', 'LEG', 1, byHand('TOP'));
    received('R2', [['TOP', 1, 40]], day(-2));
    make('PB', 1, -1, 'B');
  };
  const F = (used: string, n: number) => {
    without('F', 'TOP', 1, byHand(used));
    issue('IF', used, 1, n, 'F');
    make('PF', 1, n, 'F');
  };
  const C = (leg: number, n: number) => {
    received('R', [['DESK', 5, 10], ['LEG', 5, leg]], day(-9));
    without('C', 'DESK', 2, byHand('LEG'));
    make('PC', 1, n, 'C');
  };
  const reportsAgain = (n: number) => {
    make('PC2', 1, n, 'C');
    reopen('C');
    release('C');
  };
  const says = (...amounts: string[]) => {
    B();
    run();
    expect([report('PF'), costs().expected('B')!.material, costs().expected('C')!.material]).toEqual(amounts);
  };
  it('one that is finished changes it from its first report on', () => {
    C(10, -5);
    F('DESK', -4);
    finish('F');
    run();
    reportsAgain(0);
    finish('C');
    says('8.33', '24.17', '20');
  });
  it('what was used on the very day of a new report counts', () => {
    C(30, -5);
    F('DESK', -4);
    finish('F');
    run();
    reportsAgain(-4);
    says('15.71', '27.86', '60');
  });
  it.each<[string, number, number, number[], string[]]>([
    ['converted before the new report', -5, -3, [-6], ['10.56', '25.28', '58.43']],
    ['converted after the use', -5, -4, [-3], ['10', '25', '58.33']],
    ['two conversions, the later one posted first', -7, -4, [-3, -5], ['10.95', '25.48', '60']],
  ])('%s', (_, again, used, days, amounts) => {
    done(model.saveItem({ code: 'BOARD', unit: 'piece', decimals: 0 }));
    received('Q', [['BOARD', 5, 10]], day(-9));
    C(30, -8);
    for (const n of days) converted(`K${n}`, [['DESK', 1]], [['BOARD', 1]], day(n));
    F('BOARD', used);
    finish('F');
    run();
    reportsAgain(again);
    says(...amounts);
  });
  it('a finished order that is not settled gets no turn from it: nothing changes for it', () => {
    C(30, -5);
    F('DESK', -4);
    issue('IF2', 'TOP', 1, -3, 'F');
    finish('F');
    run();
    reportsAgain(-4);
    says('13.33', '40', '63.33');
  });
});

describe('what goes with it', () => {
  it('what was made is no receipt without a cost, and its sales show a margin', () => {
    received('R', [['LEG', 10, 2]], day(-5));
    without('A', 'DESK', 2, byHand('LEG'));
    run();
    make('P', 2);
    run();
    sold('S', [['DESK', 2, { price: 5 }]]);
    done(deliver([['S', 1, 2]], { id: 'D' }));
    billed('B', [{ goods: ordered('S'), quantity: 2, amount: 10 }], { side: 'sales' });
    run();
    expect(missing()).toEqual([]);
    expect(model.costs.margins()).toMatchObject([{ cost: '4', margin: '6' }]);
  });
  it('until the part is installed it is one, and its first run then takes the average off', () => {
    begin();
    makingThings();
    received('R', [['LEG', 10, 2]], day(-5));
    received('D', [['DESK', 1, 7]], day(-5));
    without('A', 'DESK', 2, byHand('LEG'));
    make('P', 2);
    run();
    expect(missing()).toEqual(['DESK']);
    expect(worth('P')).toEqual(['14']);
    costs().install();
    run();
    expect(missing()).toEqual([]);
    expect(worth('P')).toEqual(['4']);
  });
  it('rule 88: closing waits until the orders finished in the period are settled', () => {
    received('R', [['LEG', 10, 2]], day(-5));
    without('A', 'DESK', 2, byHand('LEG'));
    issue('I', 'LEG', 2);
    make('P', 2);
    run();
    finish();
    moveTo(T(3));
    done(model.close(T(1)));
    done(model.closeAccounts(T(-1)));
    expect(model.closeAccounts(T(1))).toMatchObject({ ok: false, rule: 88, says: expect.stringContaining('A') });
    run();
    done(model.closeAccounts(T(1)));
  });
  it('rules 89 and 91: production has what was made with its work, and what stays there is wages and what the lists show', () => {
    received('R', [['LEG', 10, 2]], day(-5));
    without('A', 'DESK', 2, byHand('LEG'), { operations: [{ number: 10, name: 'Make', workCenter: 'BENCH', minutes: 5, reported: true }] });
    run();
    issue('I', 'LEG', 2);
    make('P', 2, 0, 'A', 10);
    finish();
    run();
    expect(model.costs.figures(null, T()).changes).toEqual({ bought: '20', production: '6' });
    expect(costs().work()).toBe('6');
    done(model.close(T(-1)));
    done(model.closeAccounts(T(-1)));
  });
});
