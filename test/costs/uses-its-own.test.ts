import { describe, expect, it } from 'vitest';
import { counts, usesItsOwn, type Making } from '../../src/logic/costs/circles';

/** Rule 131 of docs/stages/04/design.md, *An order that used what it had made*, by the days of the documents alone. */
const DAYS = ['2026-01-01', '2026-01-02', '2026-01-03', '2026-01-04', '2026-01-05', '2026-01-06'];
const order = (id: string, product: string, made: [day: number, reversed?: number][], used: [item: string, day: number, quantity?: number, reversed?: number][]): Making => ({
  id, product, finished_on: null,
  made: made.map(([day, reversed], i) => ({ row: `${id}m${i}`, day: DAYS[day], quantity: 1n, reversed: reversed === undefined ? null : DAYS[reversed] })),
  used: used.map(([item, day, quantity = -1, reversed], i) => ({ row: `${id}u${i}`, item, batch: '', day: DAYS[day], quantity: BigInt(quantity), reversed: reversed === undefined ? null : DAYS[reversed] })),
});

/** The rule as it is written, for one order and one day, with every document looked at. */
const holds = (orders: Making[], id: string, on: string) => {
  const usedOn = ({ used }: Making, item: string, batch: string, day: string) =>
    used.filter((some) => some.item === item && some.batch === batch && some.day === day && some.day <= on && some.reversed !== day && (some.quantity < 0n || counts(some, on))).reduce((sum, { quantity }) => sum + quantity, 0n) < 0n;
  const uses = (one: Making) => one.used.filter((some) => some.quantity < 0n && counts(some, on) && usedOn(one, some.item, some.batch, some.day)
    && one.used.filter((other) => other.item === some.item && other.batch === some.batch && counts(other, on)).reduce((sum, { quantity }) => sum + quantity, 0n) < 0n);
  const first = (one: Making) => one.made.filter((some) => counts(some, on)).map(({ day }) => day).sort()[0];
  const own = orders.find((one) => one.id === id)!;
  if (!first(own)) return false;
  const since: Record<string, string> = { [own.product]: first(own) };
  for (const _ of orders)
    for (const other of orders)
      if (other.id !== id && first(other) && uses(other).some(({ item, day }) => since[item] <= day) && !(since[other.product] <= first(other))) since[other.product] = first(other);
  return uses(own).some(({ item, day }) => day > first(own) && since[item] <= day);
};
const through = (turnings: ReturnType<ReturnType<typeof usesItsOwn>['turnings']>, on: string) => Boolean(turnings.filter(({ day }) => day <= on).at(-1)?.keeps);

describe('An order that used what it had made', () => {
  it('counts from the day on which another order used its product, also when that one had reported before', () => {
    const orders = [order('A', 'DESK', [[1]], [['TOP', 2]]), order('B', 'TOP', [[0]], [['DESK', 4]])];
    expect(usesItsOwn(orders).turnings('A')).toEqual([{ day: DAYS[4], keeps: true }]);
    expect(usesItsOwn(orders).turnings('B')).toEqual([{ day: DAYS[4], keeps: true }]);
  });

  it('counts no more from the day on which that use is reversed', () => {
    const orders = [order('A', 'DESK', [[1]], [['TOP', 2]]), order('B', 'TOP', [[0]], [['DESK', 3, -1, 5]])];
    expect(usesItsOwn(orders).turnings('A')).toEqual([{ day: DAYS[3], keeps: true }, { day: DAYS[5], keeps: false }]);
  });

  it('does not count while more has come back than had left, and what is used then changes nothing', () => {
    const all_back = [order('A', 'DESK', [[1]], [['TOP', 2]]), order('B', 'TOP', [[0]], [['DESK', 1], ['DESK', 2, 2], ['DESK', 4]])];
    expect(usesItsOwn(all_back).turnings('A')).toEqual([]);
    const one_left = [order('A', 'DESK', [[1]], [['TOP', 2]]), order('B', 'TOP', [[0]], [['DESK', 1], ['DESK', 2, 1, 5], ['DESK', 3, 1], ['DESK', 4]])];
    expect(usesItsOwn(one_left).turnings('A')).toEqual([{ day: DAYS[5], keeps: true }]);
  });

  it('does not count when the other began to make only after the use', () => {
    const orders = [order('A', 'DESK', [[1]], [['TOP', 2]]), order('B', 'TOP', [[3]], [['DESK', 4]])];
    expect(usesItsOwn(orders).could('A')).toBe(false);
  });

  it('is what the rule says for every order and every day, whatever 3,000 circles look like', () => {
    let seed = 7;
    const below = (n: number) => ((seed = (seed * 1103515245 + 12345) % 2147483648), Math.floor((seed / 2147483648) * n));
    const ITEMS = ['A', 'B', 'C'];
    let kept = 0;
    for (let i = 0; i < 3000; i++) {
      const orders = Array.from({ length: 2 + below(4) }, (_, n) => order(
        `O${n}`, ITEMS[below(3)],
        Array.from({ length: below(3) }, () => { const day = below(6); return below(4) ? [day] : [day, day + below(6 - day)]; }),
        Array.from({ length: below(4) }, () => { const day = below(6); return below(4) ? [ITEMS[below(3)], day, below(4) ? -1 : 1] : [ITEMS[below(3)], day, -1, day + below(6 - day)]; }),
      ));
      const judge = usesItsOwn(orders);
      for (const { id } of orders)
        for (const on of DAYS) {
          const expected = holds(orders, id, on);
          kept += Number(expected);
          expect(through(judge.turnings(id), on), `${i} ${id} ${on}`).toBe(expected);
          if (expected) expect(judge.could(id)).toBe(true);
        }
    }
    expect(kept).toBeGreaterThan(1000);
  });
});
