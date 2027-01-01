import { beforeEach, describe, expect, it } from 'vitest';
import { bought, model, moveTo, OK, receive, sendBack, T } from './bench';
import { begin, billed, issued, left, received, valueRows, worth } from './cost-bench';
import { ASSEMBLE, bringBack, CHECK, DESK_LINES, DESK_STEPS, did, issueFor, makingThings, plan, recipe, release, reopen, toMake, without } from './making-bench';
import { converted } from './converting-bench';
import { decide, reject } from './quality-bench';
import type { Material, Operation } from './model';

// The model against EX-04-60, 61, 63 to 65, 97 to 99, 107, 109, 149 to 161 and 164 to 174 of docs/stages/04/examples.md, EX-06-155 and 178 of stage 6 and
// EX-07-132 of stage 7: part 4C, what a product costs. Each number of an example is the example's. "The costing job runs after every posting": `done` runs it.

const done = (answer: unknown) => {
  expect(answer).toMatchObject(OK);
  model.costs.run();
};
const day = (n: number) => ({ date: T(n) });
const byHand = (item: string, quantity = 1) => [{ item, quantity, how: 'by hand' as const }];
const piece = (...codes: string[]) => codes.forEach((code) => expect(model.saveItem({ code, unit: 'piece', decimals: 0 })).toEqual(OK));
const together = (material: string, work = '0') => ({ material, work, outside: '0' });
const cost = (order = 'A', n?: number) => model.costs.making.cost(order, n === undefined ? undefined : T(n));
const report = (id: string, n?: number) => model.costs.making.report(id, n === undefined ? undefined : T(n));
const finish = (order = 'A') => done(model.making.finish(order, { anyway: true }));
const issue = (id: string, quantity: number, n = 0, order = 'A', item = 'DESK') => done(issueFor(order, [[item, quantity]], { id, ...day(n) }));
const make = (id: string, quantity: number, n = 0, order = 'A') => done(did(order, 10, quantity, 0, { id, minutes: 0, ...day(n) }));
/** An order for DESK without a bill, of DESK itself, one a piece by hand. */
const rework = (order: string, quantity: number, more: Material[] = []) => without(order, 'DESK', quantity, [{ item: 'DESK', quantity: 1, how: 'by hand' }, ...more]);

beforeEach(() => {
  begin(true, { workOrderCosts: true });
  makingThings();
  expect(model.making.saveWorkCenter({ code: 'BENCH', hourlyRate: 36 })).toEqual(OK);
  expect(model.making.saveWorkCenter({ code: 'TABLE', hourlyRate: 24 })).toEqual(OK);
});

describe('ten desks', () => {
  const steps: Operation[] = DESK_STEPS.map((step, at) => ({ ...step, workCenter: ['BENCH', 'TABLE'][at] }));
  const check = (good: number, minutes: number) => done(did('A', CHECK, good, 0, { id: `Check ${good}`, minutes }));
  const assemble = (good: number, minutes: number, scrapped = 0, id = 'Assemble') => done(did('A', ASSEMBLE, good, scrapped, { id, minutes }));
  const extraLegs = (quantity: number) => done(issueFor('A', [['LEG', quantity]], { id: 'extra', ...day(0) }));
  /** What Finish or a later run has added since `from`. */
  const rows = (from = 0) => model.costs.making.rows('A').slice(from).map(({ document, kind, quantity, amount }) => [document, kind, quantity, amount]);

  beforeEach(() => {
    recipe('DESK 60', 'DESK', DESK_LINES.filter(({ item }) => item === 'TOP' || item === 'LEG'), { operations: steps });
    received('TOPS', [['TOP', 1000, 20]], day(-3));
    received('LEGS', [['LEG', 1000, 2.5]], day(-3));
    toMake('A', 10);
    model.costs.run();
  });
  const upToCheck6 = () => {
    extraLegs(2);
    assemble(10, 130);
    check(6, 20);
  };
  const upToCheck4 = () => {
    upToCheck6();
    check(4, 13);
  };

  it('EX-04-60 what ten desks cost', () => {
    upToCheck4();
    expect(model.costs.making.expected('A')).toMatchObject({ toMake: '10', ...together('300', '87') });
    expect([report('Check 6'), report('Check 4')]).toEqual([{ ...together('180', '52.2'), together: '232.2' }, { ...together('120', '34.8'), together: '154.8' }]);
    const before = rows().length;
    finish();
    expect(cost()).toEqual({ ...together('305', '91.2'), together: '396.2' });
    expect(rows(before)).toEqual([['Check 6', 'material', '0', '3'], ['Check 6', 'work', '0', '2.52'], ['Check 4', 'material', '0', '2'], ['Check 4', 'work', '0', '1.68']]);
    expect(left()).toEqual({ quantity: '10', value: '396.2' });
    expect(model.costs.missing()).toEqual([]);
  });
  it("EX-04-61 the supplier's bill is higher", () => {
    upToCheck4();
    finish();
    const before = rows().length;
    billed('BILL', [{ goods: { movement: 'TOPS', line: 1 }, quantity: 1000, amount: 21_000 }]);
    model.costs.run();
    // The bill is of the day of Finish: 6.00 more than without it for the first six and 4.00 for the other four.
    expect(before).toBe(rows().length);
    expect([report('Check 6').material, report('Check 4').material]).toEqual(['189', '126']);
    expect(left()).toEqual({ quantity: '10', value: '406.2' });
  });
  it('EX-04-61 with a bill of the day after: a row of its own for each', () => {
    upToCheck4();
    finish();
    const before = rows().length;
    moveTo(T(1));
    billed('BILL', [{ goods: { movement: 'TOPS', line: 1 }, quantity: 1000, amount: 21_000 }], day(1));
    model.costs.run();
    expect(rows(before)).toEqual([['Check 6', 'material', '0', '6'], ['Check 4', 'material', '0', '4']]);
    expect([left('DESK', T(0)), left('DESK', T(1))]).toEqual([{ quantity: '10', value: '396.2' }, { quantity: '10', value: '406.2' }]);
  });
  it('EX-04-63 nothing came of it', () => {
    done(model.making.finish('A', { anyway: true }));
    toMake('B', 1);
    done(did('B', ASSEMBLE, 0, 1, { minutes: 30 }));
    finish('B');
    expect(model.costs.making.losses()).toEqual({ B: { ...together('30', '18'), together: '48' } });
    expect([left('TOP').value, left('LEG').value, left('DESK').value]).toEqual(['19980', '2490', '0']);
  });
  it('EX-04-64 a new rate', () => {
    assemble(5, 60);
    done(model.making.saveWorkCenter({ code: 'BENCH', hourlyRate: 40 }));
    assemble(5, 60, 0, 'Assemble again');
    expect(cost().work).toBe('76');
  });
  it('EX-04-97 finished twice', () => {
    upToCheck6();
    finish();
    expect(cost()).toMatchObject(together('305', '86'));
    expect(rows(2)).toEqual([['Check 6', 'material', '0', '125'], ['Check 6', 'work', '0', '33.8']]);
    reopen('A');
    release('A');
    model.costs.run();
    check(4, 13);
    expect(report('Check 6')).toMatchObject(together('305', '86'));
    expect(report('Check 4')).toMatchObject(together('120', '34.8'));
    finish();
    expect(cost()).toMatchObject(together('305', '91.2'));
    expect([report('Check 6'), report('Check 4')]).toEqual([{ ...together('183', '54.72'), together: '237.72' }, { ...together('122', '36.48'), together: '158.48' }]);
    expect(left()).toEqual({ quantity: '10', value: '396.2' });
  });
  it('EX-04-99 work in progress', () => {
    const now = () => ([cost().together, model.costs.making.output('A').together, model.costs.making.inProgress().A?.together]);
    extraLegs(2);
    assemble(10, 130);
    expect(now()).toEqual(['383', '0', '383']);
    check(6, 20);
    expect(now()).toEqual(['391', '232.2', '158.8']);
    check(4, 13);
    expect(now()).toEqual(['396.2', '387', '9.2']);
    finish();
    expect(now()).toEqual(['396.2', '396.2', undefined]);
  });
  it('EX-04-107 released again before the job ran', () => {
    plan('B', 'DESK', 10);
    release('B');
    expect(issueFor('B', [['LEG', 2]], day(0))).toMatchObject(OK);
    expect(did('B', ASSEMBLE, 10, 0, { minutes: 130 })).toMatchObject(OK);
    expect(did('B', CHECK, 6, 0, { id: 'Check', minutes: 20 })).toMatchObject(OK);
    reopen('B');
    expect(model.making.save({ ...(({ id, product, from, to, materials, operations }) => ({
      id, product, from, to, quantity: 12,
      materials: materials.map(({ line, item, quantity, how, operation, warehouse }) => ({ line, item, quantity, how, operation: operation ?? undefined, warehouse })),
      operations: operations.map(({ line, number, name, setup, minutes, reported, workCenter }) => ({ line, number, name, setup, minutes, reported, workCenter: workCenter ?? undefined })),
    }))(model.making.order('B')) })).toMatchObject(OK);
    release('B');
    model.costs.run();
    expect(model.costs.making.expected('B')).toMatchObject({ toMake: '12', ...together('360', '103.8') });
    expect(report('Check')).toMatchObject(together('180', '51.9'));
  });
  it('EX-04-109 reversed at another rate', () => {
    assemble(10, 130);
    done(model.making.saveWorkCenter({ code: 'BENCH', hourlyRate: 40 }));
    done(model.making.reverse('Assemble', 'Assemble reversed'));
    expect(cost().together).toBe('0');
  });
  describe('EX-04-149 ten desks count as ten', () => {
    const expectedRows = [['Check 6', 'material', '6', '180'], ['Check 6', 'work', '0', '52.2'], ['Check 4', 'material', '4', '120'], ['Check 4', 'work', '0', '34.8']];
    it('both are finished', () => {
      upToCheck4();
      finish();
      expect(rows().slice(0, 4)).toEqual(expectedRows);
      expect(rows().slice(4).map(([, , quantity]) => quantity)).toEqual(['0', '0', '0', '0']);
      expect(left()).toEqual({ quantity: '10', value: '396.2' });
    });
    it('Check 4 is reversed before Finish', () => {
      upToCheck4();
      done(model.making.reverse('Check 4', 'Check 4 reversed'));
      expect(rows()).toEqual([...expectedRows, ['Check 4', 'material', '-4', '-120'], ['Check 4', 'work', '0', '-34.8']]);
      expect(worth('Check 4')).toEqual(['154.8']);
      expect(left()).toEqual({ quantity: '6', value: '232.2' });
    });
  });
});

describe('EX-04-157 a cent that does not divide, shared step by step', () => {
  beforeEach(() => received('LEGS', [['LEG', 100, 2.5]], day(-3)));
  it('ten dollars over three', () => {
    without('A', 'TOP', 3, [{ item: 'LEG', quantity: 1, how: 'when reported' }]);
    model.costs.run();
    const ids = ['1', '2', '3'];
    for (const id of ids) make(id, 1);
    done(issueFor('A', [['LEG', 1]], day(0)));
    expect(ids.map((id) => report(id).material)).toEqual(['2.5', '2.5', '2.5']);
    finish();
    expect(cost()).toMatchObject(together('10'));
    expect(ids.map((id) => report(id).material)).toEqual(['3.33', '3.34', '3.33']);
    expect(model.costs.making.rows('A').slice(3).map(({ amount }) => amount)).toEqual(['0.83', '0.84', '0.83']);
  });
  it('nine cents over five', () => {
    received('R', [['SCREW', 1, 0.09]], day(-3));
    without('A', 'TOP', 12, []);
    model.costs.run();
    const pieces = { a: 2, b: 6, c: 1, d: 2, e: 1 };
    for (const [id, quantity] of Object.entries(pieces)) make(id, quantity);
    expect(issueFor('A', [['SCREW', 1]], day(0))).toMatchObject(OK);
    finish();
    expect(Object.keys(pieces).map((id) => report(id).material)).toEqual(['0.02', '0.04', '0.01', '0.01', '0.01']);
  });
});

it('EX-04-98 three from four boards', () => {
  received('BOARDS', [['BOARD', 4, 25]], day(-3));
  recipe('TOP 98', 'TOP', [{ item: 'BOARD', quantity: 4 }], { makes: 3 });
  toMake('A', 3, 'TOP');
  model.costs.run();
  make('two', 2);
  expect(left('BOARD')).toEqual({ quantity: '1', value: '25' });
  make('one', 1);
  expect(left('BOARD')).toEqual({ quantity: '0', value: '0' });
  expect(model.costs.making.expected('A')).toMatchObject(together('100'));
  finish();
  expect([report('two').material, report('one').material]).toEqual(['66.67', '33.33']);
  expect(model.costs.making.rows('A')).toHaveLength(2);
});

it('EX-04-65 rework and its value', () => {
  expect(model.saveItem({ code: 'OIL', unit: 'litre', decimals: 1 })).toEqual(OK);
  received('R', [['DESK', 3, 40], ['OIL', 5, 10]], day(-1));
  rework('A', 2, [{ item: 'OIL', quantity: '0.2', how: 'when reported' }]);
  issue('I', 2);
  make('P', 2);
  finish();
  expect(worth('I')).toEqual(['-80']);
  expect(worth('P').sort()).toEqual(['-4', '84']);
  expect(left()).toEqual({ quantity: '3', value: '124' });
});

it('EX-04-150 a report reversed after the average has moved', () => {
  received('R', [['DESK', 5, 100]], day(-6));
  received('LEGS', [['LEG', 10, 84]], day(-6));
  without('A', 'DESK', 10, [{ item: 'LEG', quantity: 1, how: 'by hand' }]);
  model.costs.run();
  make('P', 10, -5);
  expect(worth('P')).toEqual(['840']);
  received('R2', [['DESK', 10, 130]], day(-4));
  done(model.making.reverse('P', 'P reversed', day(-2)));
  expect([worth('P', T(-3)), worth('P'), worth('P reversed')]).toEqual([['840'], ['1000'], ['-1000']]);
  expect(left()).toEqual({ quantity: '15', value: '1800' });
});

describe('EX-04-151 rework that uses more than there was', () => {
  const tight = (unitCost = 100) => {
    received('R', [['DESK', 2, unitCost]], day(-1));
  };
  const work = () => {
    rework('A', 3);
    issue('I1', 2);
    make('P1', 2);
    issue('I2', 2);
    make('P2', 1);
  };
  it('the orders take the last of it', () => {
    tight();
    work();
    issue('I3', 1);
    finish();
    expect([worth('I1'), worth('I2'), worth('I3')]).toEqual([['-200'], ['0'], ['-200']]);
    expect(cost()).toMatchObject(together('200'));
    expect(left()).toEqual({ quantity: '0', value: '0' });
    expect(model.costs.making.atZero().map(({ document, quantity }) => [document, quantity])).toEqual([['I2', '2'], ['I3', '1']]);
    expect(model.costs.making.takenOff().map(({ document, amount }) => [document, amount])).toEqual([['I3', '-200']]);
    expect(model.costs.making.beside()).toEqual({ returns: '0', reports: '0', takenOff: '200' });
    expect(model.costs.figures(null, T()).changes).toEqual({ bought: '200', production: '-200' });

    moveTo(T(1));
    reopen('A');
    release('A');
    for (const id of ['I3', 'I2', 'I1']) done(model.making.reverse(id, `${id} reversed`, day(1)));
    expect([worth('I1 reversed'), worth('I2 reversed'), worth('I3 reversed'), [cost().together]]).toEqual([['200'], ['0'], ['0'], ['0']]);
    finish();
    expect([worth('P1'), worth('P2')]).toEqual([['0'], ['0']]);
    expect(model.costs.making.takenOff()).toEqual([]);
    expect(left()).toEqual({ quantity: '5', value: '200' });
  });
  it('the last desk is sold', () => {
    tight();
    work();
    issued('S', [['DESK', 1]], day(0));
    finish();
    expect(worth('S')).toEqual(['-200']);
    expect(model.costs.making.takenOff()).toEqual([]);
  });
  it('released earlier, and not finished', () => {
    received('R0', [['DESK', 1, 150]], day(-9));
    rework('A', 3);
    model.costs.run();
    issued('S', [['DESK', 1]], day(-8));
    tight();
    issue('I1', 2);
    make('P1', 2);
    issue('I2', 2);
    make('P2', 1);
    issue('I3', 1);
    expect([report('P1').material, report('P2').material]).toEqual(['300', '150']);
    expect(model.costs.making.takenOff().map(({ amount }) => amount)).toEqual(['-450']);
    expect(model.costs.making.inProgress()).toMatchObject({ A: together('-250') });
  });
});

it('EX-04-152 more rework than there was, and a sale', () => {
  received('R', [['DESK', 2, 100]], day(-1));
  received('R2', [['DESK', 8, 100]], day(0));
  rework('A', 10);
  issue('I', 10);
  make('P', 10);
  finish();
  issued('S', [['DESK', 5]], day(0));
  expect([worth('I'), worth('P'), worth('S')]).toEqual([['-200'], ['200'], ['-500']]);
  expect(left()).toEqual({ quantity: '5', value: '500' });
});

it('EX-04-152 before the job has met the report', () => {
  received('R', [['DESK', 2, 100]], day(-1));
  received('R2', [['DESK', 8, 130]], day(0));
  rework('A', 10);
  issue('I', 10);
  make('P', 10);
  model.costs.run();
  expect(model.costs.making.expected('A')).toMatchObject(together('1240'));
});

it('EX-04-153 bought and sent to rework on one day', () => {
  received('R', [['DESK', 5, 100]], day(0));
  rework('A', 5);
  issue('I', 5);
  moveTo(T(1));
  make('P', 5, 1);
  finish();
  expect([worth('I'), worth('P')]).toEqual([['-500'], ['500']]);
  expect(left()).toEqual({ quantity: '5', value: '500' });
  expect(model.costs.making.takenOff()).toEqual([]);
});

describe('EX-04-154 two orders in a circle, and material that comes back', () => {
  beforeEach(() => {
    received('R', [['DESK', 2, 100]], day(-1));
    rework('A', 2);
    issue('I1', 2);
    make('P1', 2);
  });
  it('two orders', () => {
    rework('B', 2);
    issue('I2', 2, 0, 'B');
    make('P2', 2, 0, 'B');
    finish();
    finish('B');
    expect([cost().together, cost('B').together]).toEqual(['200', '0']);
    expect(left()).toEqual({ quantity: '2', value: '200' });
  });
  it('one order, of which one comes back', () => {
    issue('I2', 2);
    done(bringBack('A', [['DESK', 1]], { id: 'B', ...day(0) }));
    finish();
    expect([cost().together, worth('I1'), worth('I2'), worth('B')]).toEqual(['200', ['-200'], ['-200'], ['200']]);
    expect(model.costs.making.atZero().map(({ document, quantity }) => [document, quantity])).toEqual([['I2', '1']]);
    expect(left()).toEqual({ quantity: '1', value: '200' });
  });
});

it('EX-04-155 the same desks go through the rework twice', () => {
  received('R', [['DESK', 2, 100]], day(-2));
  rework('A', 4);
  model.costs.run();
  issue('I1', 2, -1);
  make('P', 2, -1);
  issue('I2', 2);
  moveTo(T(1));
  finish();
  expect(report('P')).toMatchObject(together('200'));
  expect(cost()).toMatchObject(together('400'));
  expect(model.costs.making.notSettled()).toEqual({ A: { ...together('200'), together: '200' } });
  expect(left()).toEqual({ quantity: '0', value: '0' });
  const rows = model.costs.valueRows();
  model.costs.run();
  expect(model.costs.valueRows()).toEqual(rows);
});

it('EX-04-158 issued and taken back on one day', () => {
  received('R1', [['DESK', 10, 10]], day(-1));
  received('R2', [['DESK', 10, 1]], day(-1));
  rework('A', 5);
  model.costs.run();
  issue('I', 5);
  done(model.making.reverse('I', 'I reversed'));
  make('P', 5);
  done(model.reverse('R1', 'R1 reversed'));
  finish();
  expect(cost().together).toBe('0');
  // What goes back leaves at what it came in at by rule 78, which is the average of T−1 without it: 10.00 and not its price.
  expect([worth('P'), worth('R1 reversed'), worth('I'), worth('I reversed')]).toEqual([['0'], ['-10'], ['-3.33'], ['3.33']]);
  expect(left()).toEqual({ quantity: '15', value: '10' });
});

it('EX-04-159 released again, then reported, then the job', () => {
  received('R', [['LEG', 1, 0.39]], day(-1));
  without('A', 'DESK', 5, [{ item: 'LEG', quantity: 1, how: 'by hand' }]);
  model.costs.run();
  expect(model.costs.making.expected('A')).toMatchObject(together('1.95'));
  reopen('A');
  release('A');
  received('dear', [['LEG', 1, 11.65]], day(0));
  expect(did('A', 10, 1, 0, { id: 'P', minutes: 0 })).toMatchObject(OK);
  model.costs.run();
  expect(model.costs.making.expected('A')).toMatchObject(together('30.1'));
  expect(report('P')).toMatchObject(together('6.02'));
});

it('EX-04-160 two orders that use each other\'s product', () => {
  received('R', [['BOARD', 1, 10]], day(-4));
  without('A', 'LEG', 1, [{ item: 'TOP', quantity: 1, how: 'by hand' }]);
  without('B', 'TOP', 1, [{ item: 'LEG', quantity: 1, how: 'by hand' }]);
  model.costs.run();
  make('PA', 1, -3, 'A');
  make('PB', 1, -2, 'B');
  issue('IA', 1, -2, 'A', 'TOP');
  done(issueFor('B', [['LEG', 1], ['BOARD', 1]], { id: 'IB', ...day(-1) }));
  finish('A');
  finish('B');
  const seen = () => [report('PA').together, report('PB').together, cost('A').together, cost('B').together, model.costs.making.notSettled(), model.costs.making.losses()];
  expect(seen()).toEqual(['0', '0', '0', '10', { B: { ...together('10'), together: '10' } }, {}]);
  model.costs.run();
  expect(seen()[4]).toEqual({ B: { ...together('10'), together: '10' } });
});

it('EX-04-161 the report of a circle is reversed the next day', () => {
  received('R', [['DESK', 4, 100]], day(-1));
  without('A', 'DESK', 2, [{ item: 'DESK', quantity: 1, how: 'by hand' }]);
  model.costs.run();
  issue('I1', 4, 0);
  make('P', 2, 0, 'A');
  issue('I2', 2, 0);
  model.costs.run();
  const seen = () => [worth('I1'), worth('I2'), worth('P'), model.costs.making.takenOff().map(({ amount }) => amount)];
  expect([worth('I1'), report('P').together, model.costs.making.takenOff().map(({ amount }) => amount), model.costs.making.atZero().map(({ document, quantity }) => [document, quantity])])
    .toEqual([['-400'], '200', ['-200'], [['I2', '2']]]);
  moveTo(T(1));
  received('R2', [['DESK', 2, 60]], day(1));
  expect(model.making.reverse('P', 'P reversed', day(1))).toMatchObject(OK);
  model.costs.run();
  expect(seen()).toEqual([['-400'], ['-200'], ['200'], []]);
  // 80.00 less than it had come in at: that much of the 600.00 is no loss.
  expect(worth('P reversed')).toEqual(['-120']);
  expect([model.costs.making.beside(), cost('A').together, model.costs.onDay('DESK')]).toEqual([{ returns: '0', reports: '-80', takenOff: '0' }, '600', { quantity: '0', value: '0' }]);
  // As the day of the circle itself was.
  expect(model.costs.making.beside(T())).toEqual({ returns: '0', reports: '0', takenOff: '200' });
  // What T+1 changes on the lines of T adds up to nothing.
  const later = ['I1', 'I2', 'P'].flatMap((id) => valueRows(id)).filter(([on]) => on === T(1)).reduce((sum, [, , amount]) => sum + Number(amount), 0);
  expect(later).toBe(0);
});

it('EX-04-156 two orders met by one run', () => {
  expect(model.saveItem({ code: 'ROD', unit: 'piece', decimals: 0 })).toEqual(OK);
  received('R', [['ROD', 20, 8]], day(-1));
  without('B', 'DESK', 2, [{ item: 'LEG', quantity: 5, how: 'by hand' }]);
  without('A', 'LEG', 10, [{ item: 'ROD', quantity: 1, how: 'by hand' }]);
  expect(issueFor('A', [['ROD', 10]], day(0))).toMatchObject(OK);
  expect(did('A', 10, 10, 0, { id: 'P', minutes: 0 })).toMatchObject(OK);
  model.costs.run();
  expect(model.costs.making.expected('A')).toMatchObject(together('80'));
  expect(worth('P')).toEqual(['80']);
  expect(model.costs.making.expected('B')).toMatchObject({ ...together('80'), withoutValue: [] });
});

it('EX-04-164 two orders met by one run, and a conversion between them', () => {
  for (const over of [[], ['PIN']]) {
    begin(true, { workOrderCosts: true });
    makingThings();
    for (const code of ['ROD', 'PEG', 'PIN']) expect(model.saveItem({ code, unit: 'piece', decimals: 0 })).toEqual(OK);
    received('R', [['ROD', 20, 8]], day(-1));
    without('B', 'DESK', 2, [{ item: 'PEG', quantity: 5, how: 'by hand' }]);
    without('A', 'LEG', 10, [{ item: 'ROD', quantity: 1, how: 'by hand' }]);
    expect(issueFor('A', [['ROD', 10]], day(0))).toMatchObject(OK);
    expect(did('A', 10, 10, 0, { id: 'P', minutes: 0 })).toMatchObject(OK);
    let from = 'LEG';
    for (const to of [...over, 'PEG']) {
      converted(`C ${to}`, [[from, 10]], [[to, 10]]);
      from = to;
    }
    model.costs.run();
    expect(model.costs.making.expected('A')).toMatchObject(together('80'));
    expect(model.costs.onDay('PEG')).toEqual({ quantity: '10', value: '80' });
    expect(model.costs.making.expected('B')).toMatchObject({ ...together('80'), withoutValue: [] });
  }
});

describe('EX-06-155 and 178 with an inspection', () => {
  const inspected = () => {
    expect(model.quality.savePlan({ id: 'LOOK', responsible: 'Ana' })).toEqual(OK);
    expect(model.quality.setItemPlans('DESK', { made: 'LOOK' })).toEqual(OK);
    received('TOPS', [['TOP', 10, 60]], day(-3));
    // 300.00 of work: 500 minutes at 36.00 an hour.
    without('A', 'DESK', 10, [{ item: 'TOP', quantity: 1, how: 'when reported' }], { operations: [{ number: 10, name: 'Assemble', workCenter: 'BENCH', minutes: 50, reported: true }] });
    done(did('A', 10, 10, 0, { minutes: 500 }));
    expect(model.costs.making.inProgress()).toEqual({ A: { ...together('600', '300'), together: '900' } });
    const hold = reject('IN-000001', 1);
    model.costs.run();
    return hold;
  };
  it('EX-06-155 what the good ones cost', () => {
    done(decide(inspected(), 'Scrap', 1));
    finish();
    expect(left()).toEqual({ quantity: '9', value: '900' });
  });
  it('EX-06-178 what came in on two days', () => {
    const hold = inspected();
    moveTo(T(1));
    done(decide(hold, 'Use as Is', 1));
    moveTo(T(2));
    finish();
    const rows = model.ledger().filter(({ reason }) => reason === 'made').map(({ row }) => row);
    const worths = rows.map((row) => model.costs.valueRows().filter((one) => one.row === row).reduce((all, { amount }) => all + Number(amount), 0));
    expect(worths).toEqual([810, 90]);
    expect(left()).toEqual({ quantity: '10', value: '900' });
  });
});

it('EX-07-132 a work order in the ring', () => {
  expect(model.saveItem({ code: 'LARGE', unit: 'piece', decimals: 0 })).toEqual(OK);
  received('R', [['LARGE', 10, 5], ['DESK', 1, 1000]], day(-1));
  converted('C', [['DESK', 1]], [['LARGE', 100]]);
  without('A', 'DESK', 1, [{ item: 'LARGE', quantity: 110, how: 'by hand' }]);
  issue('I', 110, 0, 'A', 'LARGE');
  make('P', 1);
  finish();
  expect(cost()).toMatchObject(together('50'));
  expect(worth('C')).toEqual(['-525', '525']);
  expect([left(), left('LARGE')]).toEqual([{ quantity: '1', value: '525' }, { quantity: '0', value: '0' }]);
  expect(model.costs.making.atZero().map(({ quantity }) => quantity)).toEqual(['100']);
  expect(model.costs.making.beside().takenOff).toBe('525');
});

it('EX-04-165 an issue of a circle is reversed later, dated its day', () => {
  received('R', [['LEG', 2, 100], ['TOP', 2, 10]], day(-1));
  without('A', 'TOP', 1, [{ item: 'LEG', quantity: 1, how: 'by hand' }]);
  without('B', 'LEG', 1, [{ item: 'TOP', quantity: 1, how: 'by hand' }]);
  model.costs.run();
  expect(['A', 'B'].map((id) => model.costs.making.expected(id)!.material)).toEqual(['100', '10']);
  issue('IA', 1, 0, 'A', 'LEG');
  make('PA', 1, 0, 'A');
  issue('IB', 1, 0, 'B', 'TOP');
  make('PB', 1, 0, 'B');
  expect(model.costs.onDay('TOP')).toEqual({ quantity: '2', value: '110' });
  moveTo(T(3));
  expect(model.making.reverse('IA', 'IA reversed', day(0))).toMatchObject(OK);
  expect(model.close(T())).toEqual(OK);
  expect(model.closeAccounts(T())).toMatchObject({ ok: false, rule: 88, says: 'Not valued yet: LEG, TOP' });
  model.costs.run();
  expect(model.costs.onDay('TOP')).toEqual({ quantity: '2', value: '80' });
  expect(model.closeAccounts(T())).toEqual(OK);
});

describe('amounts that leave out what no run has met, and conversions (EX-04-166 to 174)', () => {
  beforeEach(() => {
    begin(true, { workOrderCosts: true });
    makingThings();
  });
  it('EX-04-166', () => {
    received('R', [['LEG', 3, '0.3333']], day(-1));
    issued('X', [['LEG', 1]], day(-1));
    expect(model.costs.onDay('LEG')).toEqual({ quantity: '2', value: '0.67' });
    without('A', 'DESK', 1, byHand('LEG', 300));
    model.costs.run();
    expect(model.costs.making.expected('A')).toMatchObject({ material: '100.5', withoutValue: [] });
  });
  it('EX-04-167', () => {
    piece('BOARD');
    received('R', [['BOARD', 1, 40]], day(-3));
    moveTo(T(-2));
    without('A', 'TOP', 1, byHand('BOARD'));
    expect(issueFor('A', [['BOARD', 1]], day(-2))).toMatchObject(OK);
    moveTo(T(-1));
    expect(model.making.finish('A', { anyway: true })).toMatchObject(OK);
    model.costs.run();
    const lists = (n: number) => [model.costs.making.losses(T(n)), model.costs.making.inProgress(T(n))];
    const before = lists(-1);
    moveTo(T());
    reopen('A');
    model.costs.run();
    const A = { material: '40', work: '0', outside: '0', together: '40' };
    expect([before, lists(-1), lists(0)]).toEqual([[{ A }, {}], [{ A }, {}], [{}, { A }]]);
  });
  it('EX-04-168', () => {
    pegsAndLegs();
    expect(material()).toBe('80');
    expect(model.costs.making.report('P')).toMatchObject({ material: '80' });
  });
  const material = () => {
    model.costs.run();
    return model.costs.making.expected('A')!.material;
  };
  /** A makes LEG of PEG, and what it reports is converted back. */
  const pegsAndLegs = (made = 10, before = 0) => {
    piece('PEG');
    received('R', [['PEG', 10, 8]], day(-1));
    if (before > 0) received('L', [['LEG', before, 5]], day(-1));
    without('A', 'LEG', made, byHand('PEG'));
    expect(issueFor('A', [['PEG', made]], day(0))).toMatchObject(OK);
    expect(did('A', 10, made, 0, { id: 'P', minutes: 0 })).toMatchObject(OK);
    converted('C', [['LEG', 10]], [['PEG', 10]]);
  };
  it('EX-04-168, 4 LEG were there before', () => {
    pegsAndLegs(6, 4);
    expect(material()).toBe('48');
  });
  it('EX-04-169', () => {
    piece('PEG', 'BOARD');
    received('R', [['PEG', 14, 8], ['BOARD', 10, 5]], day(-1));
    without('A', 'LEG', 10, [...byHand('PEG'), ...byHand('BOARD')]);
    expect(issueFor('A', [['PEG', 10]], day(0))).toMatchObject(OK);
    expect(did('A', 10, 10, 0, { id: 'P', minutes: 0 })).toMatchObject(OK);
    converted('C', [['LEG', 10]], [['PEG', 10]]);
    converted('D', [['PEG', 10]], [['BOARD', 10]]);
    expect(material()).toBe('130');
  });
  it.each([[25, '50'], [20, '53.34']])('EX-04-169, converted back into %i', (quantity, expected) => {
    pegsAndLegs();
    converted('D', [['PEG', 10]], [['LEG', quantity]]);
    expect(material()).toBe(expected);
  });
  const reportedFirst = () => {
    received('R', [['DESK', 4, 10]], day(-1));
    without('A', 'DESK', 10, byHand('DESK'));
    expect(did('A', 10, 10, 0, { id: 'P', minutes: 0 })).toMatchObject(OK);
    without('B', 'TOP', 5, byHand('DESK'));
  };
  const sale = () => issued('X', [['DESK', 3]], { ...day(0), reason: 'sale' });
  it.each([5, 2])('EX-04-170, B brings %i back', (quantity) => {
    reportedFirst();
    sale();
    expect(issueFor('B', [['DESK', 5]], day(0))).toMatchObject(OK);
    moveTo(T(1));
    expect(bringBack('B', [['DESK', quantity]], day(1))).toMatchObject(OK);
    expect(material()).toBe('100');
  });
  it('EX-04-170, B brings them back the same day', () => {
    reportedFirst();
    expect(issueFor('B', [['DESK', 4]], day(0))).toMatchObject(OK);
    expect(bringBack('B', [['DESK', 4]], day(0))).toMatchObject(OK);
    sale();
    moveTo(T(1));
    received('N', [['DESK', 1, 24]], day(1));
    expect(material()).toBe('170');
  });
  it('EX-04-172', () => {
    received('R', [['LEG', 9, '0.33333']], day(-1));
    expect(model.costs.onDay('LEG')).toEqual({ quantity: '9', value: '3' });
    without('B', 'TOP', 5, byHand('LEG'));
    for (const quantity of [1, 3]) expect(issueFor('B', [['LEG', quantity]], day(0))).toMatchObject(OK);
    expect(bringBack('B', [['LEG', 1]], { id: 'one', ...day(0) })).toMatchObject(OK);
    moveTo(T(1));
    expect(model.making.reverse('one', 'one reversed', day(1))).toMatchObject(OK);
    expect(bringBack('B', [['LEG', 4]], { id: 'four', ...day(0) })).toMatchObject(OK);
    model.costs.run();
    expect([T(), T(1)].map((on) => model.costs.worth('four', on))).toEqual([['1.34'], ['1.33']]);
  });
  it('EX-04-171', () => {
    received('D', [['LEG', 10, 10]], day(-5));
    bought('P', [['LEG', 10, { price: 10 }]]);
    expect(receive([['P', 1, 10]], { id: 'R', ...day(-5) })).toEqual(OK);
    received('E', [['LEG', 10, 40]], day(-4));
    expect(sendBack('R', [[1, 10]], { id: 'S' })).toEqual(OK);
    without('A', 'DESK', 1, byHand('LEG', 10));
    expect(material()).toBe('250');
  });
  it('EX-04-173', () => {
    received('D', [['DESK', 10, 10]], day(-3));
    bought('O', [['DESK', 10, { price: 40 }]]);
    expect(receive([['O', 1, 10]], { id: 'R', ...day(-2) })).toEqual(OK);
    without('A', 'DESK', 10, byHand('DESK'));
    expect(did('A', 10, 10, 0, { id: 'P', minutes: 0 })).toMatchObject(OK);
    issued('X', [['DESK', 15]], { ...day(0), reason: 'sale' });
    expect(sendBack('R', [[1, 10]], { id: 'S' })).toEqual(OK);
    expect(material()).toBe('100');
  });
  it('EX-04-173, a report that is reversed the same day', () => {
    piece('PEG');
    received('R', [['PEG', 10, 8], ['LEG', 4, 5]], day(-1));
    without('A', 'LEG', 10, byHand('PEG'));
    expect(did('A', 10, 10, 0, { id: 'P', minutes: 0 })).toMatchObject(OK);
    expect(model.making.reverse('P', 'P reversed', day(0))).toMatchObject(OK);
    expect(did('A', 10, 10, 0, { id: 'P2', minutes: 0 })).toMatchObject(OK);
    converted('C', [['LEG', 4]], [['PEG', 4]]);
    expect(material()).toBe('71.43');
  });
  it('EX-04-173, a report that is reversed the next day', () => {
    received('R', [['DESK', 4, 10]], day(-1));
    without('A', 'DESK', 10, byHand('DESK'));
    expect(did('A', 10, 10, 0, { id: 'P', minutes: 0 })).toMatchObject(OK);
    moveTo(T(1));
    expect(model.making.reverse('P', 'P reversed', day(1))).toMatchObject(OK);
    issued('X', [['DESK', 3]], { ...day(1), reason: 'sale' });
    moveTo(T(2));
    received('N', [['DESK', 1, 24]], day(2));
    expect(material()).toBe('170');
  });
  it('EX-04-174', () => {
    piece('NEW');
    received('R', [['DESK', 1, 100]], day(-2));
    received('Z', [['DESK', 2, 0]], day(-2));
    converted('C', [['DESK', 2]], [['NEW', 2]]);
    converted('D', [['NEW', 1]], [['DESK', 1]]);
    without('A', 'LEG', 300, byHand('DESK'));
    expect(material()).toBe('9999');
  });
});
