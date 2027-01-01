import { beforeEach, describe, expect, it } from 'vitest';
import { batch, model, OK, T } from './bench';
import { begin, issued, left, missing, received, valueRows, worth } from './cost-bench';
import type { Material } from './model';
import { bringBack, did, issueFor, recipe, toMake, without } from './making-bench';

// The model against EX-04-108, 131, 145 to 147 and 149 of docs/stages/04/examples.md, and rules 78, 79, 89 and 129 on what a return brings back from a work
// order. Each number of an example is the example's. What work costs, and with it all of EX-04-149, is in `examples-04-product-cost.test.ts`.

const done = (answer: unknown) => expect(answer).toMatchObject(OK);
const day = (n: number) => ({ date: T(n) });
const cost = (n = 0, order = 'W') => model.costs.making.cost(order, T(n)).material;
const LEGS: Material[] = [{ item: 'LEG', quantity: 5, how: 'by hand' }];
const issue = (id: string, quantity: number, n: number, order = 'W') => done(issueFor(order, [['LEG', quantity]], { id, ...day(n) }));
const back = (id: string, quantity: number, n: number, order = 'W') => done(bringBack(order, [['LEG', quantity]], { id, ...day(n) }));
/** Posted before rule 113 refused it. */
const backAlready = (...given: Parameters<typeof back>) => model.making.beforeRule113(() => back(...given));
const reverse = (id: string, n: number) => done(model.making.reverse(id, `${id} reversed`, day(n)));

beforeEach(() => {
  begin();
  done(model.saveItem({ code: 'LEG', unit: 'piece', decimals: 0 }));
  without('W', 'DESK', 10, LEGS);
});

it('EX-04-108 the glue came back', () => {
  batch('L1');
  const glue = (id: string, quantity: number, unitCost: number, n: number) => {
    done(model.save({ id, type: 'receipt', reason: 'purchase', to: 'MAIN', partner: 'MILL', ...day(n), lines: [{ item: 'GLUE', quantity, unitCost, batch: 'L1' }] }));
    done(model.post(id));
  };
  without('G', 'DESK', 10, [{ item: 'GLUE', quantity: '0.25', how: 'by hand' }]);
  glue('R1', 10, 4, -1);
  done(issueFor('G', [['GLUE', 2.5, 'L1']], { id: 'I', ...day(-1) }));
  // 7.5 at 4.00 and 7.5 at 6.00: 5.00.
  glue('R2', 7.5, 6, 0);
  expect(left('GLUE')).toEqual({ quantity: '15', value: '75' });
  done(bringBack('G', [['GLUE', 2.5, 'L1']], { id: 'B', ...day(0) }));
  expect(worth('B')).toEqual(['10']);
  expect(cost(0, 'G')).toBe('0');
});

describe('EX-04-131 legs of today and of yesterday', () => {
  beforeEach(() => {
    received('R1', [['LEG', 20, 2]], day(-1));
    issue('I1', 6, -1);
    received('R2', [['LEG', 17, 4]], day(0));
    issue('I2', 4, 0);
  });
  it('7 come back', () => {
    back('B', 7, 0);
    expect([worth('I1'), worth('I2'), worth('B')]).toEqual([['-12'], ['-12'], ['18']]);
    expect(left('LEG')).toEqual({ quantity: '34', value: '102' });
    expect(cost()).toBe('6');
  });
  it('5 come back, then 2', () => {
    back('B1', 5, 0);
    back('B2', 2, 0);
    expect([worth('B1'), worth('B2')]).toEqual([['14'], ['4']]);
    expect(cost()).toBe('6');
  });
});

describe('EX-04-145 brought back, and then the issue was reversed', () => {
  beforeEach(() => {
    received('R1', [['LEG', 10, 2]], day(-4));
    issue('I1', 10, -4);
    received('R2', [['LEG', 10, 4]], day(-3));
    issue('I2', 10, -3);
    back('B', 10, -2);
    expect([worth('I1'), worth('I2'), worth('B')]).toEqual([['-20'], ['-40'], ['30']]);
  });
  it('the first issue', () => {
    reverse('I1', 0);
    expect(worth('I1 reversed')).toEqual(['20']);
    expect(valueRows('B')).toEqual([[T(-2), 'average', '30'], [T(), 'average', '10']]);
    expect([cost(-1), left('LEG', T(-1))]).toEqual(['30', { quantity: '10', value: '30' }]);
    expect([cost(), left('LEG')]).toEqual(['0', { quantity: '20', value: '60' }]);
  });
  it('a report that took them', () => {
    begin();
    done(model.saveItem({ code: 'LEG', unit: 'piece', decimals: 0 }));
    without('W', 'DESK', 20, [{ item: 'LEG', quantity: 1, how: 'when reported', operation: 10 }], { operations: [{ number: 10, name: 'Assemble', minutes: 1, reported: true }] });
    [['P1', 2, -4], ['P2', 4, -3]].forEach(([id, unitCost, n]) => {
      received(`for ${id}`, [['LEG', 10, Number(unitCost)]], day(Number(n)));
      done(did('W', 10, 10, 0, { id: String(id), ...day(Number(n)) }));
    });
    back('B', 10, -2);
    expect([worth('B'), [cost(-1)]]).toEqual([['30'], ['30']]);
    reverse('P1', 0);
    expect([worth('B'), [cost()]]).toEqual([['40'], ['0']]);
    expect(left('LEG')).toEqual({ quantity: '20', value: '60' });
  });
  it('the second issue', () => {
    reverse('I2', 0);
    expect([worth('I2 reversed'), worth('B', T(-1)), worth('B')]).toEqual([['40'], ['30'], ['20']]);
    expect(cost()).toBe('0');
  });
});

it('EX-04-146 brought back before it was issued', () => {
  received('R1', [['LEG', 10, 2]], day(-4));
  issue('I1', 4, -3);
  received('R2', [['LEG', 6, 4]], day(-2));
  issue('I2', 9, -1);
  const refused = bringBack('W', [['LEG', 6]], { id: 'B1', ...day(-2) });
  expect(refused).toMatchObject({ ok: false, rule: 113, cameBack: { item: 'LEG', day: T(-2), last: 'B1', left: '4', back: '6' } });
  for (const [id, quantity, n] of [['four', 4, -2], ['later', 6, -1]] as const) {
    back(id, quantity, n);
    reverse(id, n);
  }
});
it('EX-04-146 in another case: the return was posted before rule 113 refused it', () => {
  received('R1', [['LEG', 10, 2]], day(-4));
  issue('I1', 4, -3);
  received('R2', [['LEG', 6, 4]], day(-2));
  issue('I2', 9, -1);
  backAlready('B1', 6, -2);
  // The 4 that come in at 8.00 are in the day's average, as in EX-04-131: (12.00 + 24.00 + 8.00) ÷ 16 = 2.75 for the other 2.
  expect([worth('I1'), worth('B1'), worth('I2')]).toEqual([['-8'], ['13.5'], ['-24.75']]);
  expect([cost(-1), left('LEG', T(-1))]).toEqual(['19.25', { quantity: '9', value: '24.75' }]);
  back('B2', 7, 0);
  expect(worth('B2')).toEqual(['19.25']);
  expect([cost(), left('LEG')]).toEqual(['0', { quantity: '16', value: '44' }]);
});

it('EX-04-147 the return was a mistake too', () => {
  received('R1', [['LEG', 10, 2]], day(-4));
  issue('I', 10, -4);
  back('B', 10, -3);
  expect(worth('B')).toEqual(['20']);
  received('R2', [['LEG', 10, 4]], day(-2));
  reverse('B', 0);
  reverse('I', 0);
  expect([worth('B'), worth('B reversed'), worth('I reversed')]).toEqual([['20'], ['-20'], ['20']]);
  expect([cost(-1), cost()]).toEqual(['0', '0']);
  expect(left('LEG')).toEqual({ quantity: '20', value: '60' });
  expect([model.costs.making.beside(T(-1)).returns, model.costs.making.beside().returns]).toEqual(['0', '0']);
});
it('EX-04-147 in another case the 10 at 4.00 are received on the day of the return', () => {
  received('R1', [['LEG', 10, 2]], day(-4));
  issue('I', 10, -4);
  received('R2', [['LEG', 10, 4]], day(-3));
  back('B', 10, -3);
  expect(worth('B')).toEqual(['20']);
  reverse('B', 0);
  reverse('I', 0);
  expect(valueRows('B').map(([date, , amount]) => [date, amount])).toEqual([[T(-3), '20'], [T(0), '20']]);
  expect([worth('B'), worth('B reversed'), worth('I reversed')]).toEqual([['40'], ['-40'], ['20']]);
  expect(cost()).toBe('0');
  expect(left('LEG')).toEqual({ quantity: '20', value: '60' });
  expect(model.costs.making.beside().returns).toBe('0');
  expect(model.costs.outside.production().used).toBe('0');
});

describe('rule 129, beside the examples', () => {
  /** 10 at 2.00 leave on one day and 10 at 4.00 on the next: 60.00 for 20. */
  const twoIssues = () => {
    received('R1', [['LEG', 10, 2]], day(-9));
    issue('I1', 10, -9);
    received('R2', [['LEG', 30, 4]], day(-8));
    issue('I2', 10, -8);
  };

  it('everything that left on earlier days counts, whichever issue it was, and what came back is taken off', () => {
    twoIssues();
    back('B1', 5, -7);
    expect(worth('B1')).toEqual(['15']);
    received('R3', [['LEG', 40, 9]], day(-6));
    issue('I3', 5, -6);
    const third = -Number(worth('I3')[0]);
    back('B2', 20, -5);
    expect(Number(worth('B2')[0])).toBe(45 + third);
    expect(cost()).toBe('0');
  });
  it('what comes back on the day it left is worth the average with what has no cost of its own and with added costs', () => {
    received('R1', [['LEG', 10, 2]], day(-9));
    done(model.save({ id: 'R2', type: 'receipt', reason: 'purchase', to: 'MAIN', ...day(-8), lines: [{ item: 'LEG', quantity: 10 }] }));
    done(model.post('R2'));
    done(model.costs.post({ id: 'E', kind: 'added cost', date: T(-8), spread: 'by quantity', amount: 30, lines: [{ document: 'R2', line: 1 }] }));
    issue('I', 5, -8);
    back('B', 5, -8);
    // 10 and 10 at 2.00, and 30.00 on top: 70.00 for 20.
    expect([worth('B'), [cost()]]).toEqual([['17.5'], ['0']]);
  });
  it('a return is no receipt: no cost is set for it or added to it', () => {
    received('R1', [['LEG', 10, 2]], day(-9));
    issue('I', 10, -8);
    back('B', 10, -7);
    const line = { document: 'B', line: 1 };
    expect(model.costs.post({ id: 'S', kind: 'set cost', date: T(), lines: [{ ...line, cost: 6 }] })).toMatchObject({ ok: false, rule: 75 });
    expect(model.costs.post({ id: 'A', kind: 'added cost', date: T(), amount: '30', spread: 'by value', lines: [line] })).toMatchObject({ ok: false, rule: 76 });
  });
  it('what came back on the day it left is not there for a later day', () => {
    received('R1', [['LEG', 10, 2]], day(-9));
    issue('I1', 6, -9);
    back('B1', 4, -9);
    received('R2', [['LEG', 8, 10]], day(-8));
    issue('I2', 2, -8);
    expect([worth('B1'), worth('I2')]).toEqual([['8'], ['-12']]);
    // 2 are out at 2.00 and 2 at 6.00.
    back('B2', 2, -7);
    expect([worth('B2'), [cost()]]).toEqual([['8'], ['8']]);
  });
  it('another order and another batch have nothing to do with it', () => {
    without('V', 'DESK', 10, LEGS);
    received('R1', [['LEG', 10, 2]], day(-9));
    issue('I1', 10, -9, 'V');
    received('R2', [['LEG', 30, 4]], day(-8));
    issue('I2', 10, -8);
    back('B1', 5, -7);
    back('B2', 5, -7, 'V');
    expect([worth('B1'), worth('B2')]).toEqual([['20'], ['10']]);

    for (const number of ['L1', 'L2']) batch(number);
    without('G', 'DESK', 10, [{ item: 'GLUE', quantity: 1, how: 'by hand' }]);
    [['L1', 2, -9], ['L2', 4, -8]].forEach(([number, unitCost, n]) => {
      done(model.save({ id: `R ${number}`, type: 'receipt', reason: 'purchase', to: 'MAIN', ...day(Number(n)), lines: [{ item: 'GLUE', quantity: 5, unitCost: Number(unitCost), batch: String(number) }] }));
      done(model.post(`R ${number}`));
      done(issueFor('G', [['GLUE', 5, String(number)]], { id: `I ${number}`, ...day(Number(n)) }));
    });
    for (const number of ['L2', 'L1']) done(bringBack('G', [['GLUE', 5, number]], { id: `B ${number}`, ...day(-7) }));
    expect([worth('B L1'), worth('B L2')]).toEqual([['10'], ['20']]);
  });
  it('what a report took counts like an issue', () => {
    without('V', 'DESK', 10, [{ item: 'LEG', quantity: 1, how: 'when reported', operation: 10 }], { operations: [{ number: 10, name: 'Assemble', minutes: 1, reported: true }] });
    received('R1', [['LEG', 10, 2]], day(-9));
    done(did('V', 10, 10, 0, { id: 'P', ...day(-9) }));
    received('R2', [['LEG', 10, 8]], day(-8));
    back('B', 3, -8, 'V');
    expect([worth('B'), [cost(0, 'V')]]).toEqual([['6'], ['14']]);
  });
  it('a return that is reversed takes no part from that day on', () => {
    twoIssues();
    back('B1', 5, -7);
    back('B2', 10, -6);
    expect(worth('B2')).toEqual(['30']);
    // B1 is worth the average of its day then: 20 LEG at 4.00, and the 10 that are out are worth 60.00 less 30.00.
    reverse('B1', -5);
    expect(worth('B1')).toEqual(['20']);
    expect(worth('B1', T(-6))).toEqual(['15']);
    expect(worth('B2')).toEqual(['30']);
  });
  it('a return that is reversed counts for nothing in what the order has cost, whatever it and its reversal are worth', () => {
    twoIssues();
    back('B', 5, -7);
    expect([worth('B'), [cost()]]).toEqual([['15'], ['45']]);
    received('R3', [['LEG', 20, 10]], day(-6));
    reverse('B', -5);
    // Its own day had 20 LEG at 4.00, and that is what its reversal takes with it.
    expect([worth('B', T(-6)), worth('B'), worth('B reversed')]).toEqual([['15'], ['20'], ['-20']]);
    expect([cost(-6), cost()]).toEqual(['45', '60']);
    expect(model.costs.making.beside().returns).toBe('0');
    expect(model.costs.figures(null, T()).changes.production).toBe('-60');
  });
  it('a reversed return that takes the last goods with it leaves a difference that is in the cost of no order', () => {
    received('R1', [['LEG', 10, 2]], day(-9));
    issue('I', 10, -9);
    back('B', 5, -7);
    received('R2', [['LEG', 10, 10]], day(-6));
    issued('O', [['LEG', 10]], day(-5));
    reverse('B', -4);
    // 10.00 came back. 110.00 for 15 then, of which 5 were left.
    expect([worth('B'), worth('O'), worth('B reversed'), [cost()]]).toEqual([['10'], ['-73.33'], ['-36.67'], ['20']]);
    expect(model.costs.making.beside().returns).toBe('26.67');
    expect(model.costs.figures(null, T()).changes.production).toBe('-46.67');
  });
  it('an issue that is reversed is no longer among what had left, so an order that used nothing has cost nothing', () => {
    twoIssues();
    back('B', 10, -7);
    expect(worth('B')).toEqual(['30']);
    reverse('I1', -6);
    expect([worth('I1 reversed'), worth('B', T(-7)), worth('B'), [cost()]]).toEqual([['20'], ['30'], ['40'], ['0']]);
  });
  it('a later change of what the goods had cost changes what they come back at', () => {
    twoIssues();
    back('B', 10, -7);
    done(model.costs.post({ id: 'E', kind: 'set cost', date: T(-5), lines: [{ document: 'R1', line: 1, cost: 6 }] }));
    expect([worth('B', T(-6)), worth('B')]).toEqual([['30'], ['50']]);
  });
  it('what was entered with a day before the goods had left comes in at the average of its day', () => {
    received('R1', [['LEG', 20, 2]], day(-9));
    issue('I', 5, -5);
    backAlready('B', 5, -7);
    expect([worth('B'), [cost()]]).toEqual([['10'], ['0']]);
  });
  it('two returns of two days before the goods had left', () => {
    received('R1', [['LEG', 20, 2]], day(-9));
    issue('I', 8, -5);
    backAlready('B1', 5, -8);
    backAlready('B2', 3, -7);
    expect([worth('B1'), worth('B2'), [cost()]]).toEqual([['10'], ['6'], ['0']]);
  });
  it('a later share is never less than nothing', () => {
    received('R1', [['LEG', 10, 9]], day(-9));
    issue('I1', 5, -6);
    backAlready('B1', 5, -8);
    received('R2', [['LEG', 90, 1]], day(-7));
    // 45.00 came back for what then left at less: nothing is left to share, though 3 are out.
    issue('I2', 3, -5);
    back('B2', 3, -4);
    expect(worth('B1')).toEqual(['45']);
    expect(Number(worth('I1')[0]) + Number(worth('I2')[0])).toBeGreaterThan(-45);
    expect(worth('B2')).toEqual(['0']);
  });
  it('is not a receipt without a cost, and is under production', () => {
    done(model.save({ id: 'R0', type: 'receipt', reason: 'found', to: 'MAIN', ...day(-9), note: 'Behind the door', lines: [{ item: 'LEG', quantity: 5 }] }));
    done(model.post('R0'));
    done(model.costs.post({ id: 'E', kind: 'set cost', date: T(-9), lines: [{ document: 'R0', line: 1, cost: 2 }] }));
    issue('I', 5, -8);
    back('B', 2, -7);
    expect(missing()).toEqual([]);
    expect(model.costs.figures(null, T()).changes).toEqual({ counts: '10', production: '-6' });
    expect(valueRows('B')).toEqual([[T(-7), 'average', '4']]);
    reverse('B', -6);
    expect(model.costs.figures(null, T()).changes).toEqual({ counts: '10', production: '-10' });
  });
});

describe('EX-04-149 ten desks count as ten, material alone', () => {
  const rows = (...reports: string[]) => model.costs.making.rows('D').filter(({ document }) => reports.includes(document)).map(({ document, kind, quantity, amount }) => [document, kind, quantity, amount]);
  const [first, second] = [['Check 6', 'material', '6', '180'], ['Check 4', 'material', '4', '120']];
  /** The bill makes 10 DESK of 300.00, and 2 LEG of 2.50 more are used, as in EX-04-60. */
  beforeEach(() => {
    model.costs.making.install();
    received('R', [['LEG', 200, 2.5]], day(-3));
    recipe('DESK 60', 'DESK', [{ item: 'LEG', quantity: 12 }], { operations: [{ number: 10, name: 'Assemble', minutes: 1, reported: true }, { number: 20, name: 'Check', minutes: 1, reported: true }] });
    toMake('D', 10);
    issue('extra', 2, 0, 'D');
    done(did('D', 10, 10));
    done(did('D', 20, 6, 0, { id: 'Check 6' }));
    done(did('D', 20, 4, 0, { id: 'Check 4' }));
    model.costs.run();
    expect(rows('Check 6', 'Check 4')).toEqual([first, second]);
  });
  it('both are finished', () => {
    done(model.making.finish('D', { anyway: true }));
    model.costs.run();
    expect(rows('Check 6', 'Check 4')).toEqual([first, second, ['Check 6', 'material', '0', '3'], ['Check 4', 'material', '0', '2']]);
  });
  it('Check 4 is reversed before Finish', () => {
    done(model.making.reverse('Check 4', 'Check 4 reversed'));
    model.costs.run();
    // With the 4 of the kind *average* on its row and the −4 of its reversal, which are not rows of what was made, 6 are left.
    expect(rows('Check 6', 'Check 4')).toEqual([first, second, ['Check 4', 'material', '-4', '-120']]);
    done(model.making.finish('D', { anyway: true }));
    model.costs.run();
    // The 6 that were made carry all 305.00 of the material.
    expect(rows('Check 6')).toEqual([first, ['Check 6', 'material', '0', '125']]);
    expect(rows('Check 4')).toEqual([second, ['Check 4', 'material', '-4', '-120']]);
  });
});

it('rule 130: a report whose material has no value gets its row all the same, and keeps it until Finish', () => {
  model.costs.making.install();
  without('E', 'DESK', 5, [{ item: 'LEG', quantity: 5, how: 'by hand' }], { operations: [{ number: 10, name: 'Assemble', minutes: 1, reported: true }] });
  done(did('E', 10, 5, 0, { id: 'one' }));
  const rows = () => model.costs.making.rows('E').map(({ kind, quantity, amount }) => [kind, quantity, amount]);
  model.costs.run();
  expect(rows()).toEqual([['material', '5', '0']]);
  received('R', [['LEG', 10, 2]], day(0));
  model.costs.run();
  expect(rows()).toEqual([['material', '5', '0']]);
  issue('I', 5, 0, 'E');
  done(model.making.finish('E', { anyway: true }));
  model.costs.run();
  expect(rows()).toEqual([['material', '5', '0'], ['material', '0', '10']]);
});
