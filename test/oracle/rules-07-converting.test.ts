/** Points of rules 361 to 372 of docs/stages/07/design.md that no example reaches. */
import { beforeEach, describe, expect, it } from 'vitest';
import { bought, countOf, model, OK, receive, refusedBy, sendBack, sold, T } from './bench';
import { amounts, beginConverting, conversionsOn, convert, converted, drafted, glue, has, onT, received, undone } from './converting-bench';
import { addCost, billed, issued, missing, ordered, setCost, worth } from './cost-bench';
import { knots } from './fractions';

beforeEach(beginConverting);

const none = [0, 0];
const TYPED = { shareBy: 'typed shares' } as const;
const lines = (id: string) => model.converting.conversion(id)!.lines;

describe('rules 361 to 363', () => {
  it('361: an inactive item goes out and does not come in', () => {
    received('R', [['DESK', 10, 100]]);
    expect(model.saveItem({ code: 'DESK', unit: 'piece', decimals: 0, active: false })).toEqual(OK);
    converted('A', [['DESK', 5]], [['NEW', 5]]);
    expect(convert('B', [['NEW', 5]], [['DESK', 5]])).toEqual(refusedBy(11));
  });

  it('361: no service, and nothing without the batch it needs', () => {
    received('R', [['DESK', 10, 100]]);
    glue('G1', 100, 5);
    expect(model.converting.save({ id: 'A', warehouse: 'MAIN', lines: [{ side: 'out', item: 'DESK', quantity: 1 }, { side: 'in', item: 'ASSEMBLY', quantity: 1 }] })).toEqual(refusedBy(361));
    expect(convert('B', [['GLUE', 5]], [['GLUEB', 10]])).toEqual(refusedBy(15));
    expect(convert('C', [['DESK', 1]], [['NEW', 1, { newBatch: 'X' }]])).toEqual(refusedBy(15));
  });

  it('361: several lines of an item, for several batches, and nothing is left behind by a refusal', () => {
    glue('G1', 100, 5);
    glue('G2', 50, 5);
    const out = (more: number) => [['GLUE', 5, { batch: 'G1' }], ['GLUE', more, { batch: 'G2' }]] as [string, number, object][];
    expect(convert('A', out(6), [['GLUEB', 20, { newBatch: 'B9' }]])).toEqual(refusedBy(6));
    expect(() => model.batch('GLUEB', 'B9')).toThrow();
    converted('B', out(5), [['GLUEB', 12], ['GLUEB', 8, { newBatch: 'B9' }]]);
    expect(amounts('B')).toEqual([-20, -20, 24, 16]);
    expect(lines('B').slice(2).map(({ batch }) => batch)).toEqual(['B', 'B9']);
  });

  it('361: another unit is converted, and kept as it was at posting', () => {
    received('S', [['SCREW', 1000, 1]]);
    converted('A', [['SCREW', 2, { unit: 'box' }]], [['NEW', 1]]);
    expect(model.saveUnit('SCREW', 'box', 100)).toEqual(OK);
    expect(lines('A')[0]).toMatchObject({ baseQuantity: '400', baseUnitsPerUnit: '200' });
  });

  it('362: lines are counted in a unit that is not their own', () => {
    received('S', [['SCREW', 1000, 1]]);
    converted('A', [['SCREW', 300]], [['NEW', 1]], { compareIn: 'box' });
    expect(model.converting.conversion('A')!.figures).toEqual({ unit: 'box', out: '1.5', in: '0', loss: '1.5', percent: '100', leftOut: ['NEW'], compared: false });
    converted('B', [['NEW', 1]], [['SCREW', 100]], { compareIn: 'box' });
    expect(model.converting.conversion('B')!.figures).toMatchObject({ out: '0', in: '0.5', loss: '-0.5', percent: null });
  });

  it.each(['-1', '0.123456'])('363: %s is no share', (share) => {
    received('R', [['DESK', 10, 100]]);
    expect(convert('A', [['DESK', 1]], [['NEW', 1, { share }], ['OLD', 1, { share: 2 }]], TYPED)).toEqual(refusedBy(363));
  });
});

describe('rule 364', () => {
  it('follows what is converted from the day on which the cost is missed, and not before', () => {
    received('R', [['DESK', 5, 100]], { date: T(-3) });
    converted('A', [['DESK', 1]], [['OLD', 1]], { date: T(-3) });
    received('S', [['DESK', 5]], { date: T(-2) });
    converted('B', [['DESK', 1]], [['NEW', 1], ['CHAIR', 1, { share: 0 }]].map(([item, quantity, more]) => [item, quantity, { share: 1, ...(more as object) }] as [string, number, object]), { date: T(-1), ...TYPED });
    converted('C', [['NEW', 1]], [['SECOND', 1]]);
    expect(model.costs.missing().map(({ item, document }) => [item, document])).toEqual([['DESK', 'S'], ['NEW', 'B'], ['SECOND', 'C']]);
    undone('C');
    expect(missing()).toEqual(['DESK', 'NEW']);
  });
});

describe('rule 365', () => {
  /** On T−1 10 DESK at 100 and 10 NEW at 130. */
  const both = () => {
    received('D', [['DESK', 10, 100]], { date: T(-1) });
    received('N', [['NEW', 10, 130]], { date: T(-1) });
  };

  it('what comes from outside a ring brings its cost into it, and what leaves takes some', () => {
    both();
    received('E', [['EMPTY', 1, 60]], { date: T(-1) });
    converted('A', [['DESK', 10], ['EMPTY', 1]], [['NEW', 10], ['OLD', 5]], { shareBy: 'quantity' });
    converted('B', [['NEW', 5]], [['DESK', 5]]);
    // 15 a = 1,000 + 5 b, and 20 b = 1,300 + (10 a + 60) × 2/3: a = 100.125 and b = 100.375.
    expect([amounts('A'), amounts('B')]).toEqual([[-1001.25, -60, 707.5, 353.75], [-501.88, 501.88]]);
    expect([has('DESK'), has('NEW'), has('OLD')]).toEqual([[5, 500.63], [15, 1505.62], [5, 353.75]]);
  });

  it('an added cost of a conversion in a ring is part of what came in', () => {
    both();
    converted('A', [['DESK', 10]], [['NEW', 10]]);
    converted('B', [['NEW', 5]], [['DESK', 5]]);
    expect(model.costs.post({ id: 'W', kind: 'added cost', conversion: 'A', amount: 50 })).toEqual(OK);
    // 15 a = 1,000 + 5 b, and 20 b = 1,350 + 10 a: a = 107, b = 121.
    expect([amounts('A'), amounts('B')]).toEqual([[-1070, 1120], [-605, 605]]);
    expect([has('DESK'), has('NEW')]).toEqual([[5, 535], [15, 1815]]);
  });

  it('found goods come into a ring at what else there was, and are the last known cost on a later day', () => {
    both();
    expect(countOf('DESK', 12)).toEqual(OK);
    converted('A', [['DESK', 12]], [['NEW', 10]]);
    converted('B', [['NEW', 20]], [['DESK', 5]]);
    // Everything went round: DESK is what is left of 2,500, and NEW costs what the equations say.
    expect([has('DESK'), has('NEW')]).toEqual([[5, 2500], none]);
    onT(1);
    expect(countOf('NEW', 1)).toEqual(OK);
    // 17 a = 1,200 + 20 b, and 20 b = 1,300 + 12 a: a = 500 and b = 365.
    expect(has('NEW')).toEqual([1, 365]);
  });

  it('the last known cost of an item of a ring is what the books say, not the exact average of the equations', () => {
    received('D', [['DESK', 3, 1]], { date: T(-3) });
    received('N', [['NEW', 100, '0.01']], { date: T(-3) });
    converted('A', [['DESK', 2]], [['NEW', 2]]);
    converted('B', [['NEW', 102]], [['DESK', 102]]);
    // 103 a = 4 and 102 b = 1 + 2 a: b = 0.010565, but NEW has 1.08 in the books for its 102.
    expect([amounts('A'), amounts('B')]).toEqual([[-0.08, 0.08], [-1.08, 1.08]]);
    onT(1);
    expect(countOf('NEW', 1000)).toEqual(OK);
    expect(has('NEW')).toEqual([1000, 10.59]);
  });

  it.each([0, 10])('and what a conversion brought that was reversed the same day is no part of it, with DESK at %i', (cost) => {
    received('R', [['DESK', 6, cost]], { date: T(-3) });
    converted('A', [['DESK', 6]], [['NEW', 2]]);
    converted('B', [['NEW', 2]], [['DESK', 5]]);
    converted('C', [['DESK', 5]], [['NEW', 3]]);
    converted('D', [['NEW', 3]], [['DESK', 7]]);
    undone('D');
    issued('I', [['NEW', 3]]);
    // 11 a = 60 + 2 b and 5 b = 11 a: b = 20 and a = 100 / 11. The 7 of D came and went at that, also when it is nothing.
    expect(model.costs.average('DESK')).toEqual({ value: String(cost * 10), quantity: '11' });
  });

  it('an empty ring gives on what came from outside it, and what is left takes the last line', () => {
    received('D', [['DESK', 10, 100]], { date: T(-3) });
    received('E', [['EMPTY', 1, 60]], { date: T(-3) });
    converted('A', [['DESK', 10], ['EMPTY', 1]], [['NEW', 10]], { date: T(-1) });
    converted('B', [['NEW', 4]], [['DESK', 4]], { date: T(-1) });
    converted('C', [['NEW', 6]], [['DESK', 6]], { date: T(-1) });
    issued('I', [['DESK', 10]], { date: T(-3) });
    // EMPTY brings 60 to NEW, which leave with the last line of NEW and come to nothing.
    expect([amounts('A'), amounts('B'), amounts('C')]).toEqual([[0, -60, 60], none, [-60, 0]]);
    expect(conversionsOn(T(-1))).toBe(-60);
    expect([has('DESK'), has('NEW')]).toEqual([none, none]);
  });

  it('a cent that an item without stock keeps goes with its last line into the ring', () => {
    received('D', [['DESK', 5, 0.28]]);
    converted('A', [['DESK', 5]], [['NEW', 8]]);
    converted('B', [['NEW', 8]], [['DESK', 5, { share: 1 }], ['OLD', 7, { share: 1 }]], TYPED);
    converted('C', [['DESK', 5], ['OLD', 7]], [['NEW', 6]]);
    // 10 a = 1.40 + 4 b, 14 b = 10 a + 7 c and 7 c = 4 b: a = b = 0.2333…. DESK leaves with 2.33, as 1.17 and 1.16, and gets 0.94 of 1.87.
    expect([amounts('A'), amounts('B'), amounts('C')]).toEqual([[-1.17, 1.17], [-1.87, 0.94, 0.93], [-1.17, -0.93, 2.1]]);
    expect([has('DESK'), has('OLD'), has('NEW')]).toEqual([none, none, [6, 1.4]]);
  });

  it('a cent too many comes off where an item that still has stock would fall below zero', () => {
    received('D', [['DESK', 10, 0.001]]);
    received('N', [['NEW', 100, 1]]);
    converted('A', [['DESK', 10]], [['NEW', 1]]);
    for (const id of ['B', 'C']) converted(id, [['NEW', 1]], [['DESK', 1, { share: 4 }], ['OLD', 1, { share: 996 }]], TYPED);
    converted('E', [['DESK', 1]], [['NEW', 1]]);
    // DESK averages (0.01 + 0.008 b) ÷ 12, so 11 of them would leave at 0.02, and there is 0.01: 0.004 of B and of C came in as nothing.
    // NEW averages (100 + 11 d) ÷ 102 = 0.98, and keeps 100 + 0.01 − 2 × 0.98.
    expect([amounts('A'), amounts('E'), amounts('B')]).toEqual([[-0.01, 0.01], none, [-0.98, 0, 0.98]]);
    expect([has('DESK'), has('NEW')]).toEqual([[1, 0], [100, 98.05]]);
  });

  it('the line that takes the cent settles the average before the next one is looked at', () => {
    received('D', [['DESK', 10, 347.67]], { date: T(-1) });
    converted('A', [['DESK', 10]], [['NEW', 12], ['LARGE', 5]], { shareBy: 'quantity' });
    converted('B', [['NEW', 12], ['LARGE', 5]], [['DESK', 3, { share: 2.25 }], ['CHAIR', 2, { share: 3 }]], TYPED);
    issued('I', [['DESK', 3]], { date: T(-1) });
    expect(amounts('A')).toEqual([-4258.95, 3006.32, 1252.63]);
  });

  it('a cent that no round can place is left over', () => {
    received('D', [['DESK', 6, 0.03], ['NEW', 5, 0.07], ['CHAIR', 12, 0.01]], { date: T(-1) });
    converted('A', [['NEW', 5]], [['CHAIR', 12, { share: 2.25 }], ['LARGE', 9, { share: 3 }]], TYPED);
    converted('B', [['CHAIR', 24], ['LARGE', 9]], [['DESK', 15, { share: 1.5 }], ['NEW', 17, { share: 3 }], ['OLD', 3, { share: 0 }]], TYPED);
    converted('C', [['DESK', 21], ['NEW', 17]], [['OLD', 14], ['LARGE', 8]], { shareBy: 'quantity' });
    converted('E', [['OLD', 10], ['LARGE', 8]], [['CHAIR', 5]]);
    issued('I', [['CHAIR', 5]], { date: T(-1) });
    const sums = (id: string) => [-1, 1].map((sign) => amounts(id).filter((one) => one * sign > 0).reduce((all, one) => all + Math.round(one * 100), 0));
    expect(['A', 'B', 'C', 'E'].map(sums).map(([out, into]) => out + into)).toEqual([0, 1, 0, -1]);
    expect([sums('B'), sums('E')]).toEqual([[-217, 218], [-136, 135]]);
  });

  it('what leaves an item is rounded once for all of its lines', () => {
    received('D', [['DESK', 3, 100], ['NEW', 4, 0.01]], { date: T(-1) });
    for (const id of ['A', 'B']) converted(id, [['DESK', 1]], [['NEW', 1]]);
    converted('C', [['NEW', 2]], [['DESK', 1]]);
    expect(['A', 'B'].map((id) => amounts(id)[0])).toEqual([-90.01, -90]);
  });

  it('an added cost of the ring is no part of the average at which found goods come in', () => {
    both();
    expect(countOf('NEW', 12)).toEqual(OK);
    converted('A', [['DESK', 10]], [['NEW', 10]]);
    converted('B', [['NEW', 5]], [['DESK', 5]]);
    const found = () => [...model.ledger()].filter(({ item, reason }) => item === 'NEW' && reason === 'count').map(({ document }) => worth(document).map(Number));
    const before = found();
    expect(before).toEqual([[260]]);
    expect(model.costs.post({ id: 'W', kind: 'added cost', conversion: 'A', amount: 50 })).toEqual(OK);
    expect(found()).toEqual(before);
  });

  it('an empty ring leaves the last known cost as it was', () => {
    received('D', [['DESK', 10, 100], ['NEW', 1, 130]], { date: T(-3) });
    issued('J', [['NEW', 1]], { date: T(-3) });
    converted('A', [['DESK', 10]], [['NEW', 10]], { date: T(-1) });
    converted('B', [['NEW', 10]], [['DESK', 10]], { date: T(-1) });
    issued('I', [['DESK', 10]], { date: T(-3) });
    expect([amounts('A'), amounts('B')]).toEqual([none, none]);
    expect([countOf('DESK', 1), countOf('NEW', 1)]).toEqual([OK, OK]);
    expect([has('DESK'), has('NEW')]).toEqual([[1, 100], [1, 130]]);
  });

  it('three items in a circle are one ring, and a share of 0 closes none', () => {
    received('D', [['DESK', 10, 100]]);
    converted('A', [['DESK', 10]], [['NEW', 10]]);
    converted('B', [['NEW', 10]], [['OLD', 10]]);
    converted('C', [['OLD', 5]], [['DESK', 5]]);
    expect([has('DESK'), has('NEW'), has('OLD')]).toEqual([[5, 500], none, [5, 500]]);
    expect(knots(['A', 'B', 'C', 'D'], [['C', 'A'], ['A', 'B'], ['B', 'C'], ['C', 'D'], ['D', 'E']])).toEqual([['A', 'B', 'C'], ['D']]);
    expect(knots(['A', 'B', 'C'], [['C', 'B'], ['B', 'A']])).toEqual([['C'], ['B'], ['A']]);
  });

  it('a receipt that went back to the supplier the same day, in part, stays out of the equations', () => {
    received('D', [['DESK', 10, 100]]);
    received('N', [['NEW', 6, 130]]);
    issued('X', [['NEW', 6]], { reason: 'sale' });
    expect(model.reverse('X', 'Y')).toEqual(OK);
    converted('A', [['DESK', 10]], [['NEW', 4]]);
    converted('B', [['NEW', 10]], [['DESK', 10]]);
    // 20 a = 1,000 + 10 b, and 10 b = 780 + 10 a: a = 178 and b = 256. With the 6 that came back in it, b would be another.
    expect([amounts('A'), amounts('B'), amounts('X')]).toEqual([[-1780, 1780], [-2560, 2560], [-1536]]);
    expect(has('DESK')).toEqual([10, 1780]);
  });

  it('a return of that day that is reversed on a later one is an issue like any other, and the return entered for it shares with the rest', () => {
    received('D', [['DESK', 10, 100]], { date: T(-2) });
    received('N', [['NEW', 10, 200]], { date: T(-2) });
    bought('P', [['DESK', 10, { price: 130 }]]);
    expect(receive([['P', 1, 10]], { id: 'R', date: T(-1) })).toEqual(OK);
    expect(sendBack('R', [[1, 4]], { id: 'S1', date: T(-1) })).toEqual(OK);
    expect(sendBack('R', [[1, 1]], { id: 'S2', date: T(-1) })).toEqual(OK);
    converted('A', [['DESK', 10]], [['NEW', 10]], { date: T(-1) });
    converted('B', [['NEW', 5]], [['DESK', 5]], { date: T(-1) });
    expect(model.reverseDocument('S1', 'S1 reversed')).toEqual(OK);
    expect(sendBack('R', [[1, 4]], { id: 'S3' })).toEqual(OK);
    // Of the 10 of R only the 1 of S2 stays out. The 4 come in at (1,000 + 650) / 15 = 110: 24 a = 2,090 + 5 b, and 20 b = 2,000 + 10 a.
    // So a = 2,590 / 21.5 = 120.465: S2 leaves at that, S1 too, and S3 at the 440.00 of the 4.
    expect(['S1', 'S2', 'S1 reversed', 'S3'].map((id) => amounts(id))).toEqual([[-481.86], [-120.47], [481.86], [-440]]);
  });

  describe('with goods that go back (rule 77)', () => {
    const back = (id: string) => expect(model.reverse(id, `${id} reversed`, { date: T(-1) })).toEqual(OK);

    it('they leave before the ring is worked out, at what they came in at', () => {
      received('R1', [['DESK', 10, 1]], { date: T(-3) });
      received('R2', [['DESK', 10, 3]], { date: T(-3) });
      received('R3', [['DESK', 10, 4]], { date: T(-2) });
      converted('A', [['DESK', 10]], [['NEW', 10]], { date: T(-1) });
      converted('B', [['NEW', 5]], [['DESK', 5]], { date: T(-1) });
      back('R2');
      // R2 came in at 10.00. That leaves 20 worth 50.00: 25 a = 50 + 5 b, and b = a = 2.5. With R2 in it, a would be 2.
      expect([amounts('R2 reversed'), amounts('A'), amounts('B')]).toEqual([[-10], [-25, 25], [-12.5, 12.5]]);
      expect([has('DESK'), has('NEW')]).toEqual([[15, 37.5], [5, 12.5]]);
    });

    it('they leave with everything else where the rest would be worth nothing', () => {
      received('R1', [['DESK', 10, 10]], { date: T(-5) });
      received('R2', [['DESK', 10, 12]], { date: T(-5) });
      received('R3', [['DESK', 80, 0]], { date: T(-4) });
      issued('X', [['DESK', 85]], { date: T(-4) });
      converted('A', [['DESK', 5]], [['NEW', 5]], { date: T(-1) });
      converted('B', [['NEW', 2]], [['DESK', 2]], { date: T(-1) });
      back('R2');
      // R2 came in at 100.00, and the 15 there are worth 30.00: 17 a = 30 + 2 b, and b = a = 2.
      expect([amounts('R2 reversed'), amounts('A'), amounts('B')]).toEqual([[-20], [-10, 10], [-4, 4]]);
      expect([has('DESK'), has('NEW')]).toEqual([[2, 4], [3, 6]]);
    });

    it('of two items one lets its goods go at the average, and the other does not', () => {
      received('R1', [['DESK', 10, 10]], { date: T(-5) });
      received('R2', [['DESK', 10, 12]], { date: T(-5) });
      received('R3', [['DESK', 80, 0]], { date: T(-4) });
      issued('X', [['DESK', 85]], { date: T(-4) });
      received('N1', [['NEW', 10, 10]], { date: T(-5) });
      received('N2', [['NEW', 10, 12]], { date: T(-5) });
      received('N3', [['NEW', 10, 40]], { date: T(-4) });
      converted('A', [['DESK', 5]], [['NEW', 5]], { date: T(-1) });
      converted('B', [['NEW', 1]], [['DESK', 1]], { date: T(-1) });
      back('R2');
      back('N2');
      // N2 leaves at 100.00: 25 b = 500 + 5 a. R2 came in at 100.00 too and DESK would be below zero: 16 a = 30 + b. So a = 3.1646 and b = 20.6329.
      expect([amounts('A'), amounts('B'), amounts('R2 reversed'), amounts('N2 reversed')]).toEqual([[-15.82, 15.82], [-20.63, 20.63], [-31.65], [-100]]);
      expect([has('DESK'), has('NEW')]).toEqual([[1, 3.16], [24, 495.19]]);
    });

    it('a ring that is worth single cents is not taken below zero', () => {
      received('R1', [['DESK', 10, 0.01]], { date: T(-5) });
      received('R2', [['DESK', 10, 0]], { date: T(-5) });
      received('N', [['NEW', 100, 0.01]], { date: T(-5) });
      received('R3', [['DESK', 80, 0]], { date: T(-4) });
      issued('X', [['DESK', 55]], { date: T(-4) });
      converted('A', [['DESK', 1]], [['NEW', 1]], { date: T(-1) });
      for (const id of ['B', 'C', 'D']) converted(id, [['NEW', 1]], [['DESK', 1, { share: 45 }], ['OLD', 1, { share: 55 }]], { date: T(-1), ...TYPED });
      back('R2');
      // The 45 DESK are worth 0.09, and R2 came in at 0.10. What comes round is worth 0.0135, but in whole cents nothing: so R2 leaves at the average.
      expect([amounts('A'), ...['B', 'C', 'D'].map((id) => amounts(id)), amounts('R2 reversed')]).toEqual([[0, 0], [-0.01, 0, 0.01], [-0.01, 0, 0.01], [-0.01, 0, 0.01], [-0.02]]);
      expect([has('DESK'), has('NEW'), has('OLD')]).toEqual([[37, 0.07], [98, 0.97], [3, 0.03]]);
    });

    it('they leave with everything else where only what goes round would be left', () => {
      received('R1', [['DESK', 10, 10]], { date: T(-5) });
      received('R2', [['DESK', 10, 12]], { date: T(-5) });
      received('R3', [['DESK', 10, 1]], { date: T(-4) });
      converted('A', [['DESK', 26]], [['NEW', 4]], { date: T(-1) });
      converted('B', [['NEW', 4]], [['DESK', 6]], { date: T(-1) });
      back('R2');
      // 36 a = 210 + 4 b, and 4 b = 26 a: a = 21. Without the 10 the equations would have no answer.
      expect([amounts('R2 reversed'), amounts('A'), amounts('B')]).toEqual([[-210], [-546, 546], [-546, 546]]);
      expect([has('DESK'), has('NEW')]).toEqual([none, none]);
    });
  });
});

describe('rule 366', () => {
  const into = (id: string, more: object, comeIn = 'GLUEB') => convert(id, [['GLUE', 1, { batch: 'G1' }]], [[comeIn, 2, more]]);

  it('a batch without a row is dated anew, and the answer names the expiry that this replaced', () => {
    glue('G1', 50, 5);
    expect(model.saveBatch({ item: 'GLUEB', number: 'B1', expires: T(80) })).toEqual(OK);
    expect(into('A', { batch: 'B1' })).toEqual({ ok: true, replacedExpiry: T(80) });
    expect(model.batch('GLUEB', 'B1')).toMatchObject({ made: T(), expires: T(50) });
    // Taken back, it counts as one without a row again.
    undone('A');
    expect(into('B', { batch: 'B1', expires: T(20) })).toEqual({ ok: true, replacedExpiry: T(50) });
    expect(into('C', { batch: 'B1', expires: T(20) })).toEqual(refusedBy(366));
    expect(into('D', { newBatch: 'B1' })).toEqual(OK);
  });

  it('one that never expires takes nothing that does, and the other way round everything', () => {
    glue('G1', undefined, 5);
    expect(into('A', { newBatch: 'B1' })).toEqual(OK);
    expect(model.batch('GLUEB', 'B1').expires).toBeUndefined();
    // One without a row keeps the day it has, where neither the goods nor the line name one.
    expect(model.saveBatch({ item: 'GLUEB', number: 'B3', expires: T(80) })).toEqual(OK);
    expect(into('E', { batch: 'B3' })).toEqual({ ...OK, keptExpiry: T(80) });
    expect(model.batch('GLUEB', 'B3').expires).toBe(T(80));
    glue('G2', 50, 5);
    expect(convert('B', [['GLUE', 1, { batch: 'G2' }]], [['GLUEB', 2, { batch: 'B1' }]])).toEqual(refusedBy(366));
    expect(into('C', { newBatch: 'B2', expires: T(500) })).toEqual(OK);
    expect(into('D', {}, 'PASTE')).toEqual(OK);
  });

  it('a number of blanks counts as none, and one batch has one expiry', () => {
    glue('G1', 50, 5);
    expect(into('A', { newBatch: '  ' })).toEqual(OK);
    expect(model.batch('GLUEB', 'A').expires).toBe(T(50));
    const two = (id: string, first: object, second: object) => convert(id, [['GLUE', 1, { batch: 'G1' }]], [['GLUEB', 1, { newBatch: id, ...first }], ['GLUEB', 1, { newBatch: id, ...second }]]);
    expect(two('B', { expires: T(10) }, { expires: T(20) })).toEqual(refusedBy(366));
    expect(two('C', {}, { expires: T(20) })).toEqual(OK);
    expect(model.batch('GLUEB', 'C').expires).toBe(T(20));
  });
});

describe('rules 367 to 372', () => {
  it('367: a reversed conversion is on no trail', () => {
    glue('G1', 100, 5);
    converted('A', [['GLUE', 5, { batch: 'G1' }]], [['GLUEB', 10]]);
    undone('A');
    expect(model.making.whereDidItGo('GLUE', 'G1').orders).toEqual([]);
  });

  it('368: an entry names a conversion in force or receipt lines, and no cost is set for one', () => {
    received('R', [['DESK', 10, 100]]);
    drafted('A', [['DESK', 10]], [['NEW', 10]]);
    const add = (more: object) => model.costs.post({ id: 'W', kind: 'added cost', conversion: 'A', amount: 30, ...more });
    expect(add({})).toEqual(refusedBy(368));
    expect(model.converting.post('A')).toEqual(OK);
    expect(add({ date: T(1) })).toMatchObject({ ok: false });
    expect([add({ spread: 'by value' }), add({ lines: [{ document: 'R', line: 1 }] }), add({ amount: 0 })]).toEqual([refusedBy(368), refusedBy(368), refusedBy(76)]);
    expect(addCost('X', [['A', 2]], { amount: 30 })).toEqual(refusedBy(76));
    expect(setCost('S', 'A', 5, { line: 2 })).toEqual(refusedBy(75));
    // A packer's bill, used once.
    billed('P', [{ category: 'Freight', amount: 30 }]);
    expect(add({ amount: undefined, bill: { bill: 'P', line: 1 } })).toEqual(OK);
    expect(has('NEW')).toEqual([10, 1030]);
    expect(add({ id: 'W2', amount: undefined, bill: { bill: 'P', line: 1 } })).toEqual(refusedBy(76));
  });

  it('369: what comes in is free, and batches are filled in on the out lines only', () => {
    glue('G1', 100, 5);
    glue('G2', 50, 5);
    sold('S', [['GLUEB', 4]]);
    drafted('A', [['GLUE', 7]], [['GLUEB', 14]]);
    expect(model.onHand('GLUEB', 'MAIN')).toBe('0');
    expect(model.converting.fillBatches('A')).toEqual(OK);
    expect(lines('A').map(({ line, side, item, batch, quantity }) => [line, side, item, batch, String(quantity)])).toEqual(
      [[1, 'out', 'GLUE', 'G2', '5'], [2, 'in', 'GLUEB', undefined, '14'], [3, 'out', 'GLUE', 'G1', '2']],
    );
    expect(model.converting.post('A')).toEqual(OK);
    expect(model.order('S').lines[0].reserved).toBe('0');
    model.shareOut();
    expect(model.order('S').lines[0].reserved).toBe('4');
  });

  it('370: several that were reversed stay each at what it was worth, and count for goods that came back', () => {
    received('R', [['DESK', 10, 100], ['OLD', 10, 50]], { date: T(-2) });
    converted('A', [['DESK', 10]], [['NEW', 10]], { date: T(-1) });
    converted('B', [['OLD', 10]], [['NEW', 10]], { date: T(-1) });
    undone('A');
    // B is still there, so A is worth what B is.
    expect(amounts('A')).toEqual([-1000, 500]);
    undone('B');
    expect([amounts('A'), amounts('B')]).toEqual([[-1000, 1000], [-500, 500]]);
    expect([has('DESK'), has('OLD'), has('NEW')]).toEqual([[10, 1000], [10, 500], none]);
    expect(conversionsOn(T())).toBe(0);
  });

  it('370: reversed on its own day, with nothing else there, at the last known cost', () => {
    received('N', [['NEW', 1, 130]], { date: T(-2) });
    issued('I', [['NEW', 1]], { date: T(-2) });
    received('R', [['DESK', 10, 100]]);
    converted('A', [['DESK', 10]], [['NEW', 10]]);
    undone('A');
    expect(amounts('A')).toEqual([-1000, 1300]);
    expect(conversionsOn(T())).toBe(0);
  });

  it('365: what goes back on the day it came leaves an item of a ring at what the ring makes it worth, and the rest of it by itself', () => {
    received('D', [['DESK', 10, 100]], { date: T(-2) });
    bought('P', [['DESK', 10, { price: 160 }]]);
    expect(receive([['P', 1, 10]], { id: 'R', date: T(-1) })).toEqual(OK);
    converted('A', [['DESK', 2]], [['NEW', 3]], { date: T(-1) });
    converted('B', [['NEW', 2]], [['DESK', 2]], { date: T(-1) });
    expect(sendBack('R', [[1, 3]], { id: 'S3', date: T(-1) })).toEqual(OK);
    expect(sendBack('R', [[1, 2]], { id: 'S2', date: T() })).toEqual(OK);
    // Without the ring a DESK is worth 1,800.00 ÷ 15: the 2 that go back tomorrow are 240.00. With them the ring has 19 × DESK = 2,040.00 + 2 × NEW
    // and 3 × NEW = 2 × DESK, so a DESK is worth 115.4717.
    expect([worth('S3'), worth('S2')]).toEqual([['-346.42'], ['-240']]);
  });

  it('370: a reversal is not reversed, and dated no earlier than its conversion', () => {
    received('R', [['DESK', 10, 100]]);
    converted('A', [['DESK', 10]], [['NEW', 10]]);
    expect(model.converting.reverse('A', 'X', { date: T(-1) })).toEqual(refusedBy(18));
    undone('A');
    expect([model.converting.reverse('A', 'X'), model.converting.reverse('A reversed', 'X')]).toEqual([refusedBy(8), refusedBy(18)]);
  });

  it('370: what goes back leaves at what it had cost on the day before the reversal', () => {
    bought('P', [['DESK', 10, { price: 100 }]]);
    expect(receive([['P', 1, 10]], { id: 'R', date: T(-3) })).toEqual(OK);
    converted('A', [['DESK', 10]], [['NEW', 10]], { date: T(-2) });
    billed('BILL', [{ goods: ordered('P'), quantity: 10, amount: 1100 }], { date: T(-1) });
    undone('A');
    expect([amounts('A'), amounts('A reversed'), has('DESK'), has('NEW')]).toEqual([[-1100, 1100], [1100, -1100], [10, 1100], none]);
  });

  it('370: what only the ring brought on its day is left out when it is reversed on a later one', () => {
    received('D', [['DESK', 10, 100]], { date: T(-2) });
    converted('A', [['DESK', 2]], [['NEW', 3]], { date: T(-1) });
    converted('B', [['DESK', 5]], [['NEW', 5]], { date: T(-1) });
    converted('C', [['NEW', 2]], [['DESK', 2]], { date: T(-1) });
    undone('A');
    expect(amounts('A')).toEqual([-195.12, 195.12]);
    expect([has('DESK'), has('NEW'), conversionsOn(T())]).toEqual([[7, 682.93], [3, 317.07], 0]);
  });

  it('372: what came in at has the added cost in it', () => {
    received('D', [['DESK', 1, 100], ['CHAIR', 1, 40]], { date: T(-1) });
    converted('A', [['DESK', 1]], [['CHAIR', 1]]);
    expect(model.costs.post({ id: 'W', kind: 'added cost', conversion: 'A', amount: 20 })).toEqual(OK);
    model.costs.run();
    expect(model.costs.conversions.report()).toMatchObject({ compared: { lines: [{ before: '40', cameInAt: '120', times: '3' }] } });
  });

  it('372: of one item and one period', () => {
    received('R', [['DESK', 10, 100], ['CHAIR', 1, 40]], { date: T(-3) });
    converted('A', [['DESK', 1]], [['CHAIR', 1]], { date: T(-2) });
    converted('B', [['DESK', 1]], [['NEW', 1]], { date: T(-1) });
    converted('C', [['DESK', 1]], [['CHAIR', 1]]);
    model.costs.run();
    const seen = (what: Parameters<typeof model.costs.conversions.report>[0]) => {
      const report = model.costs.conversions.report(what);
      return 'compared' in report ? [report.compared, report.without].map((table) => table.lines.map(({ conversion, before }) => [conversion, before])) : report;
    };
    expect(seen({})).toEqual([[['A', '40'], ['C', '70']], [['B', null]]]);
    expect(seen({ item: 'CHAIR', through: T(-1) })).toEqual([[['A', '40']], []]);
    // The last known cost, where nothing is left.
    issued('I', [['CHAIR', 3]]);
    onT(1);
    converted('D', [['DESK', 1]], [['CHAIR', 1]]);
    model.costs.run();
    expect(seen({ from: T(1) })).toEqual([[['D', '80']], []]);
  });

  it('372: what came in at nothing stands first, and last where nobody expected more', () => {
    received('D', [['DESK', 10, 100], ['SCREW', 1, 1], ['CHAIR', 10, 40], ['NEW', 3, 33.3333]], { date: T(-2) });
    converted('A', [['DESK', 1]], [['CHAIR', 1]]);
    converted('B', [['SCREW', 1]], [['CHAIR', 1, { share: 1 }], ['LARGE', 1, { share: 1000 }]], TYPED);
    converted('C', [['DESK', 1]], [['CHAIR', 1, { share: 0 }], ['NEW', 3, { share: 1 }]], TYPED);
    model.costs.run();
    const report = model.costs.conversions.report();
    if (!('compared' in report)) throw new Error('refused');
    expect(report.compared.lines.map(({ conversion, line, before, cameInAt, times }) => [conversion, line, before, cameInAt, times])).toEqual(
      [['B', 2, '40', '0', '0'], ['A', 2, '40', '100', '2.5'], ['C', 3, '33.33333', '33.33333', '1'], ['C', 2, '40', '0', '0']],
    );
  });

  it('372: worth before is value ÷ quantity, and not the average by which the goods left', () => {
    received('D', [['DESK', 10, 100], ['NEW', 10, 130], ['EMPTY', 1, 60], ['OLD', 1, 100]], { date: T(-1) });
    converted('A', [['DESK', 10], ['EMPTY', 1]], [['NEW', 10], ['LARGE', 5]], { shareBy: 'quantity', date: T(-1) });
    converted('B', [['NEW', 5]], [['DESK', 5]], { date: T(-1) });
    converted('C', [['OLD', 1]], [['DESK', 1]]);
    model.costs.run();
    // They left at 100.125, and the 5 that stayed are worth 500.63.
    expect(model.costs.conversions.report({ from: T() })).toMatchObject({ compared: { lines: [{ conversion: 'C', before: '100.126' }] } });
  });

  it('372: without an item 200 lines are shown, with one all', () => {
    received('D', [['DESK', 300, 100], ['CHAIR', 1, 40]], { date: T(-1) });
    converted('A', [['DESK', 201]], Array.from({ length: 201 }, () => ['CHAIR', 1]));
    model.costs.run();
    const counted = (item?: string) => {
      const report = model.costs.conversions.report({ item });
      return 'compared' in report ? [report.compared.lines.length, report.compared.more] : report;
    };
    expect([counted(), counted('CHAIR')]).toEqual([[200, 1], [201, 0]]);
  });
});
