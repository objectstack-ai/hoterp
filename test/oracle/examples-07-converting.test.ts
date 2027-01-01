/** Part 7D of docs/stages/07/examples.md: EX-07-101 to 140 and 221 to 237. EX-07-132 is in `examples-04-product-cost.test.ts`. */
import { beforeEach, describe, expect, it } from 'vitest';
import { bought, countOf, model, OK, onHand, receive, refusedBy, sendBack, sold, T } from './bench';
import { amounts, beginConverting, conversionsOn, convert, converted, drafted, glue, has, onT, received, undone, type Side } from './converting-bench';
import { addCost, billed, issued, missing, ordered, setCost, valueRows } from './cost-bench';

beforeEach(beginConverting);

const none = [0, 0];
const G1: Side = ['GLUE', 25, { batch: 'G1' }];
const page = (id: string) => model.converting.conversion(id)!;
const expiry = (item: string, number: string) => model.batch(item, number).expires;
const bottled = () => {
  glue('G1', 100, 25);
  received('E', [['EMPTY', 60, 0.2]]);
  converted('CV-000001', [G1, ['EMPTY', 48]], [['GLUEB', 48]], { compareIn: 'kilogram' });
};
const boards = () => received('boards', [['BOARD', 10, 30]]);
const cut = (large?: number, small?: number, shareBy: 'quantity' | 'typed shares' | undefined = 'typed shares') => convert(
  'C', [['BOARD', 10]], [['LARGE', 10, { share: large }], ['SMALL', 20, { share: small }]], { shareBy },
);
const desks = (quantity = 10, cost = 100, date?: string) => received(`desks ${date} ${cost}`, [['DESK', quantity, cost]], { date });
const news = (quantity = 10, cost = 130, date?: string) => received(`news ${date} ${cost}`, [['NEW', quantity, cost]], { date });
/** 10 DESK for an order at a price, received on a day. */
const orderedDesks = (day: number) => {
  bought('P', [['DESK', 10, { price: 100 }]]);
  expect(receive([['P', 1, 10]], { id: 'R', date: T(day) })).toEqual(OK);
};
const bill = (price: number, day = 0) => billed('BILL', [{ goods: ordered('P'), quantity: 10, amount: price * 10 }], { date: T(day) });

describe('part 7D', () => {
  it('EX-07-101 a drum into bottles', () => {
    bottled();
    expect(amounts('CV-000001')).toEqual([-100, -9.6, 109.6]);
    expect([has('GLUEB'), has('EMPTY'), has('GLUE')]).toEqual([[48, 109.6], [12, 2.4], none]);
    expect(page('CV-000001').figures).toEqual({ unit: 'kilogram', out: '25', in: '24', loss: '1', percent: '4', leftOut: ['EMPTY'], compared: false });
    expect(expiry('GLUEB', 'CV-000001')).toBe(T(100));
    expect([page('CV-000001').wentOut, page('CV-000001').cameIn]).toEqual(['GLUE, EMPTY', 'GLUEB']);
  });

  it('EX-07-102 a new code', () => {
    desks();
    converted('C', [['DESK', 10]], [['NEW', 10]]);
    expect([has('DESK'), has('NEW')]).toEqual([none, [10, 1000]]);
    expect(valueRows('C')).toEqual([[T(), 'average', '-1000'], [T(), 'converted', '1000']]);
  });

  it.each([[3, 1], [75, 25]])('EX-07-103 cut by shares %d and %d', (large, small) => {
    boards();
    expect(cut(large, small)).toEqual(OK);
    expect([has('LARGE'), has('SMALL')]).toEqual([[10, 225], [20, 75]]);
    expect(page('C').lines.map((line) => 'percent' in line && line.percent)).toEqual([false, '75', '25']);
  });

  it('EX-07-104 cut by quantity', () => {
    boards();
    expect(cut(undefined, undefined, 'quantity')).toEqual(OK);
    expect([has('LARGE'), has('SMALL')]).toEqual([[10, 100], [20, 200]]);
  });

  it('EX-07-105 nobody said how', () => {
    boards();
    glue('G1', 100, 25);
    drafted('A', [['BOARD', 10]], [['LARGE', 10], ['SMALL', 20]]);
    drafted('B2', [G1], [['GLUEB', 2], ['PASTE', 23]], { shareBy: 'quantity' });
    drafted('D', [['BOARD', 10]], [['LARGE', 10, { share: 3 }], ['SMALL', 20]], { shareBy: 'typed shares' });
    drafted('E', [['BOARD', 10]], [['LARGE', 10, { share: 0 }], ['SMALL', 20, { share: 0 }]], { shareBy: 'typed shares' });
    expect(['A', 'B2', 'D', 'E'].map((id) => model.converting.post(id))).toEqual(Array(4).fill(refusedBy(363)));
    expect([has('BOARD'), has('GLUE')]).toEqual([[10, 300], [25, 100]]);
  });

  it('EX-07-106 offcuts for nothing', () => {
    boards();
    expect(cut(1, 0)).toEqual(OK);
    expect([has('LARGE'), has('SMALL')]).toEqual([[10, 300], [20, 0]]);
    expect(missing()).toEqual([]);
  });

  it('EX-07-107 a cent that does not divide', () => {
    received('boards', [['BOARD', 1, 100]]);
    converted('C', [['BOARD', 1]], [['LARGE', 1], ['SMALL', 1], ['SECOND', 1]], { shareBy: 'quantity' });
    expect(amounts('C')).toEqual([-100, 33.33, 33.34, 33.33]);
  });

  it('EX-07-108 the bill comes later', () => {
    orderedDesks(-5);
    converted('C', [['DESK', 10]], [['NEW', 10]], { date: T(-3) });
    issued('I', [['NEW', 4]], { reason: 'sale', date: T(-2) });
    bill(110, -1);
    expect(valueRows('C')).toEqual([[T(-3), 'average', '-1000'], [T(-3), 'converted', '1000'], [T(-1), 'average', '-100'], [T(-1), 'converted', '100']]);
    expect(valueRows('I')).toEqual([[T(-2), 'average', '-400'], [T(-1), 'average', '-40']]);
    expect(has('NEW')).toEqual([6, 660]);
    expect([-3, -2, -1, 0].map((day) => has('DESK', T(day)))).toEqual(Array(4).fill(none));
  });

  it('EX-07-109 a chain on one day', () => {
    boards();
    // The later step is posted first: goods of T are there already.
    converted('C', [['BOARD', 10]], [['LARGE', 10]]);
    converted('D', [['LARGE', 10]], [['SMALL', 20]]);
    expect(has('SMALL')).toEqual([20, 300]);
    model.costs.run();
    expect(model.costs.notValued()).toEqual([]);
  });

  it('EX-07-110 half of it back', () => {
    desks();
    converted('C', [['DESK', 10]], [['NEW', 10]]);
    converted('D', [['NEW', 4]], [['DESK', 4]]);
    expect([has('DESK'), has('NEW')]).toEqual([[4, 400], [6, 600]]);
  });

  it.each([false, true])('EX-07-111 and 112 a ring with stock on both sides, sold from: %s', (isSold) => {
    desks(10, 100, T(-1));
    news(10, 130, T(-1));
    converted('C', [['DESK', 10]], [['NEW', 10]]);
    converted('D', [['NEW', 5]], [['DESK', 5]]);
    if (isSold) issued('I', [['DESK', 2]], { reason: 'sale' });
    expect([amounts('C'), amounts('D')]).toEqual([[-1060, 1060], [-590, 590]]);
    expect([has('DESK'), has('NEW')]).toEqual([isSold ? [3, 318] : [5, 530], [15, 1770]]);
    if (isSold) expect(amounts('I')).toEqual([-212]);
  });

  it('EX-07-113 a cent left in a ring', () => {
    received('R', [['DESK', 1, 100]]);
    converted('A', [['DESK', 1]], [['NEW', 1]]);
    converted('B', [['NEW', 1]], [['DESK', 1]]);
    converted('C', [['DESK', 1]], [['SECOND', 3]]);
    converted('D', [['SECOND', 3]], [['NEW', 3]]);
    expect(['A', 'B', 'C', 'D'].map((id) => amounts(id))).toEqual([[-66.67, 66.67], [-33.33, 33.33], [-66.66, 66.66], [-66.66, 66.66]]);
    expect([has('DESK'), has('SECOND'), has('NEW')]).toEqual([none, none, [3, 100]]);
  });

  it('EX-07-233 found after a ring', () => {
    received('R', [['DESK', 1, 100]]);
    converted('A', [['DESK', 1]], [['NEW', 1]]);
    converted('B', [['NEW', 1]], [['DESK', 1]]);
    converted('C', [['DESK', 1]], [['SECOND', 3]]);
    converted('D', [['SECOND', 3]], [['NEW', 3]]);
    onT(1);
    expect(countOf('DESK', 30)).toEqual(OK);
    expect(has('DESK')).toEqual([30, 1999.95]);
  });

  it('EX-07-230 a ring, and one of its conversions reversed later', () => {
    desks(10, 100, T(-1));
    converted('A', [['DESK', 2]], [['NEW', 3]]);
    converted('B', [['DESK', 5]], [['NEW', 5]]);
    converted('C', [['NEW', 2]], [['DESK', 2]]);
    expect(amounts('A')).toEqual([-195.12, 195.12]);
    onT(1);
    undone('A');
    expect([amounts('B'), amounts('C')]).toEqual([[-487.8, 487.8], [-170.73, 170.73]]);
    expect([has('DESK'), has('NEW'), conversionsOn(T(1))]).toEqual([[7, 682.93], [3, 317.07], 0]);
  });

  it('EX-07-231 a receipt goes back from an item of a ring', () => {
    for (const [id, price, day] of [['1', 100, -2], ['2', 130, -1]] as const) {
      bought(`P${id}`, [['DESK', 10, { price }]]);
      expect(receive([[`P${id}`, 1, 10]], { id: `R${id}`, date: T(day) })).toEqual(OK);
    }
    converted('A', [['DESK', 10]], [['NEW', 10]]);
    converted('B', [['NEW', 5]], [['DESK', 5]]);
    expect(sendBack('R1', [[1, 4]], { id: 'S' })).toEqual(OK);
    expect(valueRows('S')).toEqual([[T(), 'average', '-400']]);
    expect([amounts('A'), amounts('B')]).toEqual([[-1187.5, 1187.5], [-593.75, 593.75]]);
    expect([has('DESK'), has('NEW')]).toEqual([[11, 1306.25], [5, 593.75]]);
  });

  it('EX-07-232 a ring that is worth single cents', () => {
    received('R1', [['DESK', 10, '0.01']], { date: T(-4) });
    received('R2', [['DESK', 10, '0.01']], { date: T(-4) });
    received('R3', [['DESK', 80, 0]], { date: T(-3) });
    issued('I', [['DESK', 55]], { date: T(-3) });
    received('N', [['NEW', 100, '0.01']], { date: T(-3) });
    expect(has('DESK')).toEqual([45, 0.09]);
    converted('A', [['DESK', 1]], [['NEW', 1]], { date: T(-1) });
    for (const id of ['B', 'C', 'D']) converted(id, [['NEW', 1]], [['DESK', 1, { share: 45 }], ['OLD', 1, { share: 55 }]], { date: T(-1), shareBy: 'typed shares' });
    expect(model.reverse('R2', 'R2 reversed', { date: T(-1) })).toEqual(OK);
    expect(valueRows('R2 reversed')).toEqual([[T(-1), 'average', '-0.02']]);
    expect([has('DESK'), has('NEW'), has('OLD')]).toEqual([[37, 0.07], [98, 0.97], [3, 0.03]]);
  });

  describe('EX-07-114 an issue dated back empties the ring', () => {
    const issueBack = () => issued('I', [['DESK', 10]], { date: T(-3) });
    const more = () => {
      desks(10, 100, T(-3));
      desks(5, 100, T(-1));
      converted('C', [['DESK', 15]], [['NEW', 15]], { date: T(-1) });
    };

    it('and nothing else came', () => {
      desks(10, 100, T(-3));
      converted('C', [['DESK', 10]], [['NEW', 10]], { date: T(-1) });
      converted('D', [['NEW', 10]], [['DESK', 10]], { date: T(-1) });
      issueBack();
      expect(amounts('I')).toEqual([-1000]);
      expect([amounts('C'), amounts('D')]).toEqual([none, none]);
      expect(['C', 'D'].map((id) => model.costs.conversions.worth(id))).toEqual(Array(2).fill(expect.objectContaining({ worth: '0', costNotKnown: true })));
    });

    it('with 5 more', () => {
      more();
      converted('D', [['NEW', 15]], [['DESK', 10]], { date: T(-1) });
      issueBack();
      expect([amounts('I'), amounts('C'), amounts('D')]).toEqual([[-1000], [-500, 0], none]);
      expect(conversionsOn(T(-1))).toBe(-500);
      expect([has('DESK'), has('NEW')]).toEqual([none, none]);
    });

    it('but for something that leaves the ring', () => {
      more();
      converted('D', [['NEW', 15]], [['DESK', 10], ['SECOND', 5]], { date: T(-1), shareBy: 'quantity' });
      issueBack();
      expect([amounts('C'), amounts('D')]).toEqual([[-1500, 1500], [-1500, 1000, 500]]);
      expect([has('DESK'), has('NEW'), has('SECOND')]).toEqual([none, none, [5, 500]]);
      expect(conversionsOn(T(-1))).toBe(0);
    });
  });

  it('EX-07-115 a cost that is missing', () => {
    received('R', [['DESK', 5]]);
    converted('C', [['DESK', 5]], [['NEW', 5]]);
    expect(model.costs.missing()).toEqual([{ item: 'DESK', document: 'R', line: 1 }, { item: 'NEW', document: 'C', line: 2 }]);
    expect(setCost('S', 'R', 80)).toEqual(OK);
    expect(has('NEW')).toEqual([5, 400]);
    expect(missing()).toEqual([]);
  });

  it.each([[undefined, 40, { keptExpiry: T(40) }], [20, 20, { replacedExpiry: T(40) }]])('EX-07-234 a batch that has a day already, typed T+%s', (typed, expires, told) => {
    received('R', [['DESK', 1, 10]]);
    expect(model.saveBatch({ item: 'GLUE', number: 'L9', expires: T(40) })).toEqual(OK);
    expect(convert('C', [['DESK', 1]], [['GLUE', 1, { batch: 'L9', ...(typed === undefined ? {} : { expires: T(typed) }) }]])).toEqual({ ...OK, ...told });
    expect(expiry('GLUE', 'L9')).toBe(T(expires));
  });
  it.each([[undefined, 50], [30, 30], [60, null]])('EX-07-116 the earliest expiry, typed T+%s', (typed, expires) => {
    glue('G1', 100, 5);
    glue('G2', 50, 5);
    const answer = convert('C', [['GLUE', 5, { batch: 'G1' }], ['GLUE', 5, { batch: 'G2' }]], [['GLUEB', 20, { newBatch: 'B9', ...(typed === undefined ? {} : { expires: T(typed) }) }]]);
    if (expires === null) {
      expect(answer).toEqual(refusedBy(366));
      expect(() => model.batch('GLUEB', 'B9')).toThrow();
      return;
    }
    expect(answer).toEqual(OK);
    expect(expiry('GLUEB', 'B9')).toBe(T(expires));
  });

  const bottles = (number: string, days: number) => {
    expect(model.saveBatch({ item: 'GLUEB', number, expires: T(days) })).toEqual(OK);
    expect(model.save({ id: number, type: 'receipt', reason: 'purchase', to: 'MAIN', lines: [{ item: 'GLUEB', quantity: 1, batch: number }] })).toEqual(OK);
    expect(model.post(number)).toEqual(OK);
  };
  it('EX-07-117 into a batch that is there', () => {
    bottles('B7', 80);
    bottles('B8', 40);
    glue('G2', 50, 5);
    const into = (id: string, batch: string) => convert(id, [['GLUE', 5, { batch: 'G2' }]], [['GLUEB', 10, { batch }]]);
    expect(into('A', 'B7')).toEqual(refusedBy(366));
    expect(into('B', 'B8')).toEqual(OK);
    expect(expiry('GLUEB', 'B8')).toBe(T(40));
    expect(model.onHand('GLUEB', 'MAIN', 'B8')).toBe('11');
  });

  it('EX-07-118 an expired, a blocked and a held batch', () => {
    glue('G3', -1, 5);
    glue('G4', 100, 5);
    glue('G5', 100, 5);
    expect(model.quality.block('GLUE', 'G4', 'Smells')).toMatchObject(OK);
    expect(model.quality.holdGoods({ item: 'GLUE', warehouse: 'MAIN', batch: 'G5', quantity: 3 }, { reason: 'other', what: 'Lumps' })).toMatchObject(OK);
    expect(['G3', 'G4', 'G5'].map((batch) => convert(batch, [['GLUE', 5, { batch }]], [['GLUEB', 10]]))).toEqual([refusedBy(16), refusedBy(215), refusedBy(204)]);
  });

  it('EX-07-119 reserved for somebody', () => {
    desks();
    sold('S', [['DESK', 8]]);
    expect(convert('C', [['DESK', 5]], [['NEW', 5]])).toEqual(expect.objectContaining({ ok: false, rule: 42, reservedFor: ['S'] }));
    converted('D', [['DESK', 2]], [['NEW', 2]]);
  });

  it('EX-07-120 where did it go', () => {
    bottled();
    expect(model.save({ id: 'I', type: 'issue', reason: 'sale', from: 'MAIN', partner: 'NORTH', lines: [{ item: 'GLUEB', quantity: 10, batch: 'CV-000001' }] })).toEqual(OK);
    expect(model.post('I')).toEqual(OK);
    const of = (item: string, batch: string | null, quantity: string) => ({ item, batch, quantity });
    const stop = { level: 1, order: 'CV-000001', converted: T(), used: [of('EMPTY', null, '48'), of('GLUE', 'G1', '25')], made: [of('GLUEB', 'CV-000001', '48')] };
    expect(model.making.whereDidItGo('GLUE', 'G1')).toEqual({ orders: [stop], movements: [{ document: 'I', reason: 'sale', date: T(), ...of('GLUEB', 'CV-000001', '10') }] });
    expect(model.making.whatIsInIt('GLUEB', 'CV-000001')).toEqual({ orders: [stop], movements: [{ document: 'glue G1', reason: 'purchase', date: T(), ...of('GLUE', 'G1', '25') }] });
  });

  const addWork = () => {
    boards();
    expect(cut(3, 1)).toEqual(OK);
    expect(model.costs.post({ id: 'W', kind: 'added cost', conversion: 'C', amount: 30 })).toEqual(OK);
  };
  it('EX-07-121 work to be paid', () => {
    addWork();
    expect([has('LARGE'), has('SMALL')]).toEqual([[10, 247.5], [20, 82.5]]);
    expect(valueRows('C').slice(1)).toEqual([[T(), 'added', '22.5'], [T(), 'converted', '225'], [T(), 'added', '7.5'], [T(), 'converted', '75']]);
  });

  it('EX-07-122 ten became a hundred, by mistake', () => {
    desks(10, 100, T(-1));
    news(10, 100, T(-1));
    converted('C', [['DESK', 10]], [['NEW', 100]]);
    undone('C');
    expect([has('DESK'), has('NEW')]).toEqual([[10, 1000], [10, 1000]]);
    expect(conversionsOn(T())).toBe(0);
  });

  it('EX-07-229 reversed days later, and bought dearer since', () => {
    desks(10, 100, T(-5));
    converted('C', [['DESK', 10]], [['NEW', 10]], { date: T(-5) });
    news(10, 120, T(-2));
    undone('C');
    expect(amounts('C reversed')).toEqual([1000, -1000]);
    expect([has('DESK'), has('NEW')]).toEqual([[10, 1000], [10, 1200]]);
    expect(conversionsOn(T())).toBe(0);
  });

  it('EX-07-124 partly sold', () => {
    desks();
    converted('C', [['DESK', 10]], [['NEW', 10]]);
    issued('I', [['NEW', 4]], { reason: 'sale' });
    expect(model.converting.reverse('C', 'X')).toEqual(expect.objectContaining({ ok: false, rule: 6, short: [expect.objectContaining({ item: 'NEW' })] }));
    converted('D', [['NEW', 6]], [['DESK', 6]]);
    expect([has('DESK'), has('NEW'), amounts('I')]).toEqual([[6, 600], none, [-400]]);
  });

  it('EX-07-125 the same item on both sides', () => {
    glue('G1', 100, 5);
    expect(convert('A', [['GLUE', 5, { batch: 'G1' }]], [['GLUE', 5, { newBatch: 'B2' }]])).toEqual(refusedBy(361));
    expect(convert('B', [['GLUE', 5, { batch: 'G1' }], ['GLUE', 1, { batch: 'G1' }]], [])).toEqual(refusedBy(361));
    received('S', [['SCREW', 1000, 1]]);
    expect(convert('C', Array(500).fill(['SCREW', 1]), [['NEW', 1]])).toEqual(refusedBy(361));
    converted('D', Array(499).fill(['SCREW', 1]), [['NEW', 1]]);
  });

  it('EX-07-126 dated back to when it was good', () => {
    glue('G3', -1, 5, 4, T(-3));
    const back = (id: string, by: 'clerk' | 'manager') => convert(id, [['GLUE', 5, { batch: 'G3' }]], [['GLUEB', 10]], { date: T(-2), by: [by] });
    expect(back('A', 'clerk')).toEqual(refusedBy('role'));
    expect(back('B', 'manager')).toEqual(OK);
    expect(expiry('GLUEB', 'B')).toBe(T(-1));
  });

  it('EX-07-127 who may', () => {
    desks();
    expect(convert('C', [['DESK', 5]], [['NEW', 5]], { by: ['clerk'] })).toEqual(OK);
    expect(model.converting.reverse('C', 'X', { by: ['clerk'] })).toEqual(refusedBy('role'));
    expect(model.costs.conversions.worth('C', ['clerk'])).toEqual(refusedBy('role'));
    expect(model.converting.conversion('C', ['employee'])).toBeNull();
    expect(model.converting.conversion('C', ['clerk'])).not.toBeNull();
    expect(model.converting.reverse('C', 'X', { by: ['manager'] })).toEqual(OK);
  });

  it('EX-07-128 copy', () => {
    bottled();
    onT(3);
    expect(model.converting.copy('CV-000001', 'CV-000002')).toEqual(OK);
    const { status, date, lines, wentOut } = page('CV-000002');
    expect([status, date, wentOut]).toEqual(['draft', T(3), '']);
    expect(lines).toEqual([['out', 'GLUE', 25], ['out', 'EMPTY', 48], ['in', 'GLUEB', 48]].map(([side, item, quantity], at) => ({ line: at + 1, side, item, quantity })));
  });

  it('EX-07-129 goods without a cost in a ring', () => {
    received('R', [['DESK', 5]]);
    converted('C', [['DESK', 5]], [['NEW', 5]]);
    converted('D', [['NEW', 2]], [['DESK', 2]]);
    expect([has('DESK'), has('NEW')]).toEqual([[2, 0], [3, 0]]);
    expect([...new Set(missing())]).toEqual(['DESK', 'NEW']);
    expect(setCost('S', 'R', 80)).toEqual(OK);
    expect([has('DESK'), has('NEW')]).toEqual([[2, 160], [3, 240]]);
    expect(missing()).toEqual([]);
  });

  it('EX-07-129 and with other goods of the item', () => {
    received('R', [['BOARD', 6, 20]]);
    converted('C', [['BOARD', 6]], [['SMALL', 12]]);
    received('S', [['SMALL', 12]]);
    converted('D', [['SMALL', 24]], [['BOARD', 6]]);
    expect(amounts('C')).toEqual([-120, 120]);
    expect(amounts('D')).toEqual([-120, 120]);
    expect([has('BOARD'), has('SMALL')]).toEqual([[6, 120], none]);
    expect(new Set(missing())).toEqual(new Set(['BOARD', 'SMALL']));
  });

  it('EX-07-130 a bill for a ring', () => {
    orderedDesks(-2);
    news(10, 130, T(-2));
    converted('C', [['DESK', 10]], [['NEW', 10]], { date: T(-1) });
    converted('D', [['NEW', 5]], [['DESK', 5]], { date: T(-1) });
    bill(103);
    expect([valueRows('C').at(-1), valueRows('D').at(-1)]).toEqual([[T(), 'converted', '24'], [T(), 'converted', '6']]);
    expect([has('DESK'), has('NEW')]).toEqual([[5, 542], [15, 1788]]);
  });

  it('EX-07-131 there and back on two days', () => {
    orderedDesks(-3);
    converted('C', [['DESK', 10]], [['NEW', 10]], { date: T(-3) });
    converted('D', [['NEW', 10]], [['DESK', 10]], { date: T(-2) });
    bill(110, -1);
    expect([valueRows('C').at(-1), valueRows('D').at(-1)]).toEqual(Array(2).fill([T(-1), 'converted', '100']));
    expect([has('DESK'), has('NEW')]).toEqual([[10, 1100], none]);
  });


  it('EX-07-133 reversed, with other stock on its day', () => {
    desks(10, 100, T(-5));
    news(10, 130, T(-5));
    converted('C', [['DESK', 10]], [['NEW', 10]], { date: T(-5) });
    undone('C');
    expect(valueRows('C').at(-1)).toEqual([T(), 'converted', '300']);
    expect(amounts('C reversed')).toEqual([1000, -1300]);
    expect([has('DESK'), has('NEW')]).toEqual([[10, 1000], [10, 1300]]);
    expect(conversionsOn(T())).toBe(0);
  });

  it('EX-07-134 reversed too late', () => {
    desks();
    converted('C', [['DESK', 10]], [['NEW', 10]]);
    sold('S', [['NEW', 4]]);
    expect(model.converting.reverse('C', 'X')).toEqual(expect.objectContaining({ ok: false, rule: 42, reservedFor: ['S'] }));
    expect(model.reopen('S')).toEqual(OK);
    expect(model.cancel('S')).toEqual(OK);
    expect(model.quality.holdGoods({ item: 'NEW', warehouse: 'MAIN', quantity: 2 }, { reason: 'other', what: 'Scratched' })).toMatchObject(OK);
    expect(model.converting.reverse('C', 'X')).toEqual(expect.objectContaining({ ok: false, rule: 204, keptBy: ['HG-000001'] }));
    expect(page('C').status).toBe('posted');
  });

  it('EX-07-135 reversed after work was added', () => {
    addWork();
    undone('C');
    expect([has('BOARD'), has('LARGE'), has('SMALL')]).toEqual([[10, 300], none, none]);
    expect(model.costs.addedToGone()).toEqual(['W']);
  });

  it('EX-07-136 an expiry that is lost', () => {
    glue('G2', 5, 5);
    const lose = (id: string, by: 'clerk' | 'manager') => convert(id, [['GLUE', 5, { batch: 'G2' }]], [['PASTE', 5]], { by: [by] });
    expect(lose('A', 'clerk')).toEqual(refusedBy('role'));
    expect(lose('B', 'manager')).toEqual({ ok: true, expiryLost: T(5) });
  });
  it('EX-07-228 bottles, and an empty drum', () => {
    glue('G2', 90, 50);
    const drum = (id: string, share: number, by: 'clerk' | 'manager') => convert(
      id, [['GLUE', 25, { batch: 'G2' }]], [['GLUEB', 48, { share: 1 }], ['EMPTY', 1, { share }]], { shareBy: 'typed shares', by: [by] },
    );
    expect(drum('A', 0, 'clerk')).toEqual(OK);
    expect(expiry('GLUEB', 'A')).toBe(T(90));
    expect(drum('B', 0.1, 'clerk')).toEqual(refusedBy('role'));
    expect(drum('B2', 0.1, 'manager')).toEqual({ ok: true, expiryLost: T(90) });
  });
  it('366: a share of 0 loses the expiry where nothing with batches has a share above 0', () => {
    glue('G2', 90, 50);
    const into = (id: string, bottles: number, paste: number) => convert(
      id, [['GLUE', 5, { batch: 'G2' }]], [['GLUEB', 9, { share: bottles }], ['EMPTY', 1, { share: 0 }], ['PASTE', 1, { share: paste }]], { shareBy: 'typed shares', by: ['manager'] },
    );
    expect(into('A', 0, 1)).toEqual({ ok: true, expiryLost: T(90) });
    expect(convert('B', [['GLUE', 5, { batch: 'G2' }]], [['EMPTY', 1, { share: 0 }], ['PASTE', 1, { share: 1 }]], { shareBy: 'typed shares', by: ['clerk'] })).toEqual(refusedBy('role'));
    // A share that is typed says nothing while the cost is shared by quantity.
    expect(convert('C', [['GLUE', 5, { batch: 'G2' }]], [['EMPTY', 1, { share: 0 }], ['GLUEB', 9]], { shareBy: 'quantity', by: ['clerk'] })).toEqual(refusedBy('role'));
  });

  it('EX-07-137 more than went out, and nothing to compare', () => {
    glue('G1', undefined, 20);
    desks(100);
    converted('A', [['GLUE', 10, { batch: 'G1' }]], [['GLUEB', 24]], { compareIn: 'kilogram' });
    converted('B', [['DESK', 100]], [['SCREW', 1]]);
    converted('C', [['GLUE', 10, { batch: 'G1' }]], [['EMPTY', 5]]);
    expect(page('A').figures).toEqual({ unit: 'kilogram', out: '10', in: '12', loss: '-2', percent: '-20', leftOut: [], compared: true });
    expect(page('B').figures).toEqual({ unit: 'piece', out: '100', in: '1', loss: '99', percent: '99', leftOut: [], compared: true });
    expect(page('C').figures).toMatchObject({ loss: null, percent: null, compared: false });
  });

  it('EX-07-138 two at once', () => {
    desks();
    drafted('A', [['DESK', 10]], [['NEW', 10]]);
    drafted('B', [['DESK', 10]], [['NEW', 10]]);
    // One call runs after the other: whoever is second finds what the first left.
    expect([model.converting.post('B'), model.converting.post('A')]).toEqual([OK, refusedBy(6)]);
    glue('G1', 100, 10);
    for (const id of ['C', 'D']) converted(id, [['GLUE', 5, { batch: 'G1' }]], [['GLUEB', 10, { newBatch: 'B9' }]]);
    expect(model.onHand('GLUEB', 'MAIN', 'B9')).toBe('20');
  });

  it('EX-07-139 entered after a count', () => {
    desks(10, 100, T(-1));
    expect([countOf('DESK', 10), countOf('NEW', 0)]).toEqual([OK, OK]);
    expect(convert('C', [['DESK', 10]], [['NEW', 10]], { date: T(-1) })).toMatchObject({ ok: true, again: [{ item: 'DESK' }, { item: 'NEW' }] });
    expect(onHand('NEW')).toBe('10');
  });

  it('EX-07-140 in a closed period', () => {
    desks(10, 100, T(-1));
    expect(model.close(T(-1))).toEqual(OK);
    expect(convert('C', [['DESK', 10]], [['NEW', 10]], { date: T(-1) })).toEqual(refusedBy(13));
  });

  it('EX-07-221 undone at once, in a ring', () => {
    desks(10, 1000);
    converted('A', [['DESK', 10]], [['NEW', 10]]);
    converted('B', [['NEW', 10]], [['DESK', 5]]);
    undone('B');
    converted('C', [['NEW', 10]], [['DESK', 2]]);
    expect([has('DESK'), has('NEW')]).toEqual([[2, 10_000], none]);
    expect(conversionsOn(T())).toBe(0);
    expect([amounts('A'), amounts('C'), amounts('B')]).toEqual([[-50_000, 50_000], [-50_000, 50_000], [-50_000, 25_000]]);
  });

  it('EX-07-222 a receipt undone at once, in a ring', () => {
    desks(10, 1000);
    desks(5, 2000);
    expect(model.reverse('desks undefined 2000', 'X')).toEqual(OK);
    converted('A', [['DESK', 10]], [['NEW', 10]]);
    converted('B', [['NEW', 10]], [['DESK', 2]]);
    expect([has('DESK'), has('NEW')]).toEqual([[2, 10_000], none]);
  });

  it('EX-07-223 a sale undone at once, in a ring', () => {
    desks(10, 130, T(-1));
    converted('A', [['DESK', 10]], [['NEW', 2]]);
    converted('B', [['NEW', 2]], [['DESK', 3]]);
    issued('I', [['DESK', 3]], { reason: 'sale' });
    expect(model.reverse('I', 'X')).toEqual(OK);
    expect([has('DESK'), has('NEW')]).toEqual([[3, 1300], none]);
    expect(model.costs.figures(T(), T()).changes).toEqual({});
  });

  it('EX-07-224 undone, and nothing else there but the ring', () => {
    desks();
    converted('A', [['DESK', 2]], [['NEW', 3]]);
    undone('A');
    converted('B', [['DESK', 5]], [['NEW', 5]]);
    converted('C', [['NEW', 2]], [['DESK', 2]]);
    expect([has('DESK'), has('NEW')]).toEqual([[7, 700], [3, 300]]);
    expect(conversionsOn(T())).toBe(0);
  });

  it('EX-07-225 a sale brought back, and the conversion reversed later', () => {
    desks(10, 100, T(-1));
    converted('C', [['DESK', 10]], [['NEW', 10]], { date: T(-1) });
    issued('I', [['NEW', 2]], { reason: 'sale', date: T(-1) });
    expect(model.reverse('I', 'X', { date: T(-1) })).toMatchObject(OK);
    undone('C');
    expect([has('DESK'), has('NEW')]).toEqual([[10, 1000], none]);
    expect([T(-1), T()].map((day) => model.costs.figures(day, day).changes)).toEqual([{ bought: '1000' }, {}]);
  });

  it('EX-07-226 an offcut goes back into use', () => {
    boards();
    converted('A', [['BOARD', 10]], [['LARGE', 4, { share: 1 }], ['SMALL', 2, { share: 0 }]], { shareBy: 'typed shares' });
    converted('B', [['SMALL', 2]], [['BOARD', 1]]);
    expect([has('LARGE'), has('BOARD'), has('SMALL')]).toEqual([[4, 272.73], [1, 27.27], none]);
    expect(missing()).toEqual([]);
  });

  it('EX-07-227 what conversions cost', () => {
    orderedDesks(-1);
    received('CH', [['CHAIR', 10, 40]], { date: T(-1) });
    for (const [desk, chair] of [[1, 1], [2, 4], [4, 5], [1, 6]]) converted(`${desk} to ${chair}`, [['DESK', desk]], [['CHAIR', chair]]);
    converted('new', [['DESK', 1]], [['NEW', 1]]);
    converted('for nothing', [['DESK', 1]], [['CHAIR', 2, { share: 0 }], ['OLD', 1, { share: 1 }]], { shareBy: 'typed shares' });
    const open = (by?: ('manager' | 'clerk' | 'purchasing')[], day = 0) => model.costs.conversions.report({ from: T(day), through: T(day) }, by);
    const table = () => {
      const report = open();
      if (!('compared' in report)) throw new Error('refused');
      const seen = ({ conversion, cameInAt, times }: (typeof report.compared.lines)[number]) => [conversion, cameInAt, times];
      return [report.compared.lines.map(seen), report.without.lines.map(seen), report.notValued];
    };
    expect(table()).toEqual([[], [], 7]);
    model.costs.run();
    expect(table()).toEqual([
      [['1 to 1', '100', '2.5'], ['1 to 6', '16.66667', '0.42'], ['4 to 5', '80', '2'], ['2 to 4', '50', '1.25'], ['for nothing', '0', '0']], [['new', '100', null], ['for nothing', '100', null]], 0,
    ]);
    bill(130, -1);
    model.costs.run();
    const after = [['4 to 5', '104', '2.6'], ['1 to 6', '21.66667', '0.54'], ['2 to 4', '65', '1.63'], ['for nothing', '0', '0']];
    expect(table()).toEqual([[['1 to 1', '130', '3.25'], ...after], [['new', '130', null], ['for nothing', '130', null]], 0]);
    onT(1);
    undone('1 to 1');
    model.costs.run();
    expect(table()[0]).toEqual(after);
    expect(open(undefined, 1)).toMatchObject({ compared: { lines: [] }, without: { lines: [] } });
    expect([open(['clerk']), open(['clerk', 'purchasing'])]).toEqual([refusedBy('role'), refusedBy('role')]);
    expect(open(['manager'])).toMatchObject({ compared: { more: 0 } });
  });
});

describe('what goes back from a ring', () => {
  const at = (n: number) => ({ date: T(n) });
  it('EX-07-235', () => {
    received('D', [['DESK', 10, 100]], at(-3));
    bought('P', [['DESK', 10, { price: 100 }]]);
    expect(receive([['P', 1, 10]], { id: 'R', ...at(-2) })).toEqual(OK);
    converted('A', [['DESK', 20]], [['NEW', 20]]);
    converted('B', [['NEW', 20]], [['DESK', 10]]);
    expect(sendBack('R', [[1, 10]], { id: 'S' })).toEqual(OK);
    expect([amounts('A'), amounts('B'), amounts('S')]).toEqual([[-4000, 4000], [-4000, 4000], [-2000]]);
    expect([has('DESK'), has('NEW')]).toEqual([[0, 0], [0, 0]]);
  });
  it('EX-07-236', () => {
    received('D', [['DESK', 10, 100], ['NEW', 10, 50]], at(-3));
    bought('P', [['DESK', 10, { price: 100 }]]);
    bought('Q', [['NEW', 10, { price: 50 }]]);
    expect(receive([['P', 1, 10]], { id: 'R', ...at(-2) })).toEqual(OK);
    expect(receive([['Q', 1, 10]], { id: 'N', ...at(-2) })).toEqual(OK);
    issued('X', [['DESK', 10], ['NEW', 10]], { ...at(-1), reason: 'sale' });
    converted('A', [['DESK', 5]], [['NEW', 5]]);
    converted('B', [['NEW', 10]], [['DESK', 5]]);
    expect(sendBack('R', [[1, 10]], { id: 'S' })).toEqual(OK);
    expect(sendBack('N', [[1, 5]], { id: 'S2' })).toEqual(OK);
    expect([amounts('S'), amounts('S2'), amounts('A'), amounts('B')]).toEqual([[-1250], [-250], [-625, 625], [-875, 875]]);
    expect([has('DESK'), has('NEW')]).toEqual([[0, 0], [0, 0]]);
  });
  it('EX-07-236, less than nothing without what the ring brings', () => {
    received('D', [['DESK', 10, 100], ['NEW', 10, 50]], at(-3));
    bought('P', [['DESK', 10, { price: 100 }]]);
    bought('Q', [['NEW', 10, { price: 50 }]]);
    expect(receive([['P', 1, 10]], { id: 'R', ...at(-2) })).toEqual(OK);
    expect(receive([['Q', 1, 10]], { id: 'N', ...at(-2) })).toEqual(OK);
    issued('X', [['DESK', 17]], { ...at(-1), reason: 'sale' });
    converted('A', [['DESK', 2]], [['NEW', 2]]);
    converted('B', [['NEW', 20]], [['DESK', 9]]);
    expect(sendBack('R', [[1, 10]], { id: 'S' })).toEqual(OK);
    expect([amounts('S'), amounts('A'), amounts('B')]).toEqual([[-1187.5], [-237.5, 237.5], [-1125, 1125]]);
    expect([has('DESK'), has('NEW')]).toEqual([[0, 0], [2, 112.5]]);
  });
  it('EX-07-237', () => {
    received('R', [['DESK', 1, 100]]);
    converted('A', [['DESK', 1]], [['NEW', 1]]);
    converted('B', [['NEW', 1]], [['DESK', 1]]);
    converted('C', [['DESK', 1]], [['SECOND', 3]]);
    converted('D', [['SECOND', 3]], [['NEW', 3]]);
    received('E', [['DESK', 1, 50]]);
    expect(model.reverse('E', 'E reversed')).toEqual(OK);
    onT(1);
    expect(countOf('DESK', 30)).toEqual(OK);
    expect(has('DESK')).toEqual([30, 1999.95]);
  });
});
