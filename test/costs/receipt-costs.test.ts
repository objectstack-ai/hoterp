import { describe, expect, it } from 'vitest';
import { counted, fromCoins, fromCounted } from '../../src/logic/amounts';
import { missing, worthForOrder, worthOfPlain, type CameIn, type OrderCost, type PlainLine, type Worth, type Written } from '../../src/logic/costs/receipt-costs';

/** `T(-3)` is three days before the day of the story. */
const T = (days: number) => new Date(Date.UTC(2026, 5, 30 + days)).toISOString().slice(0, 10);
const receipt = (ledger: string, day: number, quantity: number, others: Partial<CameIn> = {}): CameIn =>
  ({ ledger, line: ledger, item: 'DESK', day: T(day), quantity: counted(quantity), reversed: null, returns: [], set: [], added: [], ...others });
const back = (day: number, quantity: number, reversed: number | null = null) => ({ day: T(day), quantity: counted(quantity), reversed: reversed === null ? null : T(reversed) });
const cost = (from: number, amount: number | null, ordered: number, others: Partial<OrderCost> = {}): OrderCost => ({ from: T(from), amount, currency: 'USD', ordered, rate: 1, ...others });

type Row = [ledger: string, day: number, amount: number, state: 'expected' | 'final'];
const inWords = (rows: Written[]): Row[] =>
  rows.map(({ ledger, day, amount, expected }) => [ledger, Math.round((Date.parse(day) - Date.parse(T(0))) / 86_400_000), fromCoins(amount, 'USD'), expected ? 'expected' : 'final']);
const daysOf = (goods: CameIn[], costs: OrderCost[] = []) =>
  [...goods.flatMap((some) => [some, ...some.returns]).flatMap(({ day, reversed }) => [day, ...(reversed ? [reversed] : [])]), ...costs.map(({ from }) => from)].filter((day) => day >= goods[0].day);
/** The rows that a posting would add to those that are there. */
const forOrder = (goods: CameIn[], costs: OrderCost[], { written = [] as Written[], open = '', company = 'USD' } = {}) =>
  missing(goods.map(({ ledger }) => ledger), daysOf(goods, costs), open, written, (day) => worthForOrder(goods, costs, [], company, day));
const plain = (goods: CameIn, line: Partial<PlainLine>, { written = [] as Written[], open = '' } = {}) =>
  missing([goods.ledger], daysOf([goods]), open, written, (day) => [worthOfPlain(goods, { quantity: fromCounted(goods.quantity), unit_cost: null, to_be_billed: true, ...line }, [], 'USD', day)]);

describe('What a receipt costs', () => {
  it('EX-03-51, EX-03-52, EX-03-53: as long as nothing is billed, the price of the order, expected', () => {
    expect(inWords(forOrder([receipt('R', -10, 10)], [cost(-12, 1000, 10)]))).toEqual([['R', -10, 1000, 'expected']]);
    expect(inWords(forOrder([receipt('A', -9, 6), receipt('B', -7, 4)], [cost(-12, 100, 10)]))).toEqual([['A', -9, 60, 'expected'], ['B', -7, 40, 'expected']]);
  });

  it('EX-03-54: what went back is taken off on the day it went back', () => {
    const goods = [receipt('A', -9, 6, { returns: [back(-8, 2)] }), receipt('B', -7, 4)];
    expect(inWords(forOrder(goods, [cost(-10, 100, 10)]))).toEqual([['A', -9, 60, 'expected'], ['A', -8, -20, 'expected'], ['B', -7, 40, 'expected']]);
    // Rule 74: the return is reversed, and the goods are here again from that day on.
    goods[0].returns = [back(-8, 2, -5)];
    expect(inWords(forOrder(goods, [cost(-10, 100, 10)]))).toEqual([['A', -9, 60, 'expected'], ['A', -8, -20, 'expected'], ['B', -7, 40, 'expected'], ['A', -5, 20, 'expected']]);
  });

  it('EX-03-57: a receipt that is reversed is worth nothing from that day on', () => {
    expect(inWords(plain(receipt('R', -6, 10, { reversed: T(-3) }), { unit_cost: 1000 }))).toEqual([['R', -6, 10_000, 'expected'], ['R', -3, -10_000, 'expected']]);
    expect(plain(receipt('R', -3, 10, { reversed: T(-3) }), { unit_cost: 1000 })).toEqual([]);
  });

  it('EX-03-65, EX-03-66, EX-03-120, EX-03-126: the amount of the order is converted and rounded once', () => {
    const worth = (costs: OrderCost[], quantity = 10) => inWords(forOrder([receipt('R', 0, quantity)], costs))[0]?.[2];
    expect(worth([cost(0, 800, 10, { currency: 'EUR', rate: 0.8 })])).toBe(1000);
    expect(worth([cost(0, 1072.5, 10)])).toBe(1072.5);
    expect(worth([cost(0, 139.43, 10, { currency: 'EUR', rate: '0.784000000000' })])).toBe(177.84);
    expect(worth([cost(0, 800, 10, { currency: 'EUR', rate: 0.784 })])).toBe(1020.41);
    // 100,000 yen for 3, of which 2 came, at 156.25 yen for a dollar.
    expect(worth([cost(0, 100_000, 3, { currency: 'JPY', rate: 156.25 })], 2)).toBe(426.67);
  });

  it('EX-03-113: the first row of an order line holds for earlier days too', () => {
    const goods = receipt('R', -20, 50);
    expect(inWords(forOrder([goods], [cost(-30, 4000, 50, { currency: 'EUR', rate: 0.9 })]))).toEqual([['R', -20, 4444.44, 'expected']]);
    expect(inWords(forOrder([goods], [cost(-10, 4000, 50, { currency: 'EUR', rate: 0.8 })]))).toEqual([['R', -20, 5000, 'expected']]);
  });

  it('EX-03-126: a price that comes later counts from the day of its Confirm', () => {
    const goods = [receipt('R', -28, 100)];
    expect(inWords(forOrder(goods, [cost(-30, null, 100)]))).toEqual([]);
    expect(inWords(forOrder(goods, [cost(-30, null, 100), cost(-2, 5000, 100)]))).toEqual([['R', -2, 5000, 'expected']]);
    // And one that is taken away again (rule 75).
    expect(inWords(forOrder(goods, [cost(-30, 5000, 100), cost(-2, null, 100)]))).toEqual([['R', -28, 5000, 'expected'], ['R', -2, -5000, 'expected']]);
  });

  it('of two Confirms on one day the last one counts', () => {
    expect(inWords(forOrder([receipt('R', 0, 10)], [cost(0, 100, 10), cost(0, 120, 10)]))).toEqual([['R', 0, 120, 'expected']]);
  });

  it('EX-03-111, EX-03-122: without an order it is quantity × unit cost, and final when no supplier will bill it', () => {
    expect(inWords(plain(receipt('R', 0, 10), { unit_cost: 100, to_be_billed: false }))).toEqual([['R', 0, 1000, 'final']]);
    expect(inWords(plain(receipt('R', 0, 6), { unit_cost: 10.001 }))).toEqual([['R', 0, 60.01, 'expected']]);
    // By the box: the cost is that of one unit of the line, which is rounded for the whole line.
    expect(inWords(plain(receipt('R', 0, 600), { quantity: 3, unit_cost: 9.995 }))).toEqual([['R', 0, 29.99, 'expected']]);
    expect(plain(receipt('R', 0, 10), {})).toEqual([]);
  });

  it('a cost of zero is a cost, and says for how many (EX-03-128)', () => {
    const [row] = plain(receipt('R', 0, 10), { unit_cost: 0 });
    expect(row).toMatchObject({ amount: 0n, quantity: counted(10) });
  });

  it('adds only what is missing, and nothing in a period closed for accounts (rule 73)', () => {
    const [goods, costs] = [[receipt('A', -9, 6, { returns: [back(-8, 2)] }), receipt('B', -7, 4)], [cost(-10, 100, 10)]];
    const written = forOrder(goods, costs);
    expect(forOrder(goods, costs, { written })).toEqual([]);
    expect(inWords(forOrder(goods, [...costs, cost(-3, 110, 10)], { written }))).toEqual([['A', -3, 4, 'expected'], ['B', -3, 4, 'expected']]);
    // What would be dated before the first open day takes that day.
    expect(inWords(forOrder(goods, costs, { open: T(-5) }))).toEqual([['A', -5, 40, 'expected'], ['B', -5, 40, 'expected']]);
    expect(inWords(forOrder(goods, costs, { open: T(-5), written: written.slice(0, 1) }))).toEqual([['A', -5, -20, 'expected'], ['B', -5, 40, 'expected']]);
  });

  it('is right on every day by itself, whatever was entered in which order', () => {
    let seed = 11;
    const upTo = (most: number) => (seed = (seed * 48_271) % 2_147_483_647) % most;
    for (let story = 0; story < 200; story++) {
      const goods: CameIn[] = [];
      const costs = [cost(-20, 100 + upTo(90_000) / 100, 10)];
      let written: Written[] = [];
      for (let step = 0; step < 6; step++) {
        const kind = upTo(4);
        const some = goods[upTo(goods.length || 1)];
        if (kind === 0 && some && !some.reversed && !some.returns.length) some.reversed = T(-upTo(Math.round((Date.parse(T(0)) - Date.parse(some.day)) / 86_400_000) + 1));
        else if (kind === 1 && some && !some.reversed && some.quantity > counted(1)) some.returns.push({ day: some.day, quantity: counted(1), reversed: null });
        else if (kind === 2) costs.push(cost(-5 + step, upTo(20_000) / 100, 10));
        else goods.push(receipt(`R${step}`, -1 - upTo(15), 2 + upTo(5)));
        if (!goods.length) continue;
        const [ledgers, days] = [goods.map(({ ledger }) => ledger), [...goods.flatMap((one) => daysOf([one])), ...costs.map(({ from }) => from)]];
        const worthOn = (day: string): Worth[] => worthForOrder(goods, costs, [], 'USD', day);
        written = [...written, ...missing(ledgers, days, '', written, worthOn)];
        for (let day = -21; day <= 0; day++)
          worthOn(T(day)).forEach(({ expected }, i) => {
            const there = written.filter((row) => row.ledger === ledgers[i] && row.day <= T(day)).reduce((total, { amount }) => total + amount, 0n);
            expect(there, `story ${story}, step ${step}, ${ledgers[i]} on ${T(day)}`).toBe(expected.amount);
          });
      }
    }
  });
});
