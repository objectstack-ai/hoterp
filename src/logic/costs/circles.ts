import { sum } from '../amounts.js';
import type { Circles } from './average-days.js';
import { close, used } from './circle-days.js';
import { grouped } from './reading.js';

/**
 * Which work orders take items round in a circle on a day, and which use on a later day what they had made: rules 133 and 131 of docs/stages/04/design.md. It works with what orders.ts has read, and reads nothing itself. Both
 * depend on the documents alone, and never on what anything is worth.
 */

/** What a work order did. Days are YYYY-MM-DD, quantities as in average-days.ts. Everything is in the order of posting, without the reversals: `reversed` is the day from which one counts. */
export interface Making {
  id: string;
  product: string;
  finished_on: string | null;
  /** What came in of the product, by row of the stock ledger. */
  made: { row: string; day: string; quantity: bigint; reversed: string | null }[];
  /** What left for the order, below zero, and what came back. */
  used: { row: string; item: string; batch: string; day: string; quantity: bigint; reversed: string | null }[];
}
type Used = Making['used'];

/** Whether something is there on a day, with what is dated through it. */
export const counts = (some: { day: string; reversed: string | null }, on: string) => some.day <= on && !(some.reversed && some.reversed <= on);
const byBatch = (used: Used) => [...grouped(used, ({ item, batch }) => `${item} ${batch}`).values()];

/** The items that an order used on a day, less what was undone on that day. What is taken back later was used all the same. */
const usedOn = (used: Used, day: string, on: string) => {
  const today = used.filter((some) => some.day === day && some.day <= on && some.reversed !== day && (some.quantity < 0n || counts(some, on)));
  return new Set(byBatch(today).filter((some) => sum(some.map(({ quantity }) => quantity)) < 0n).map(([{ item }]) => item));
};

/** Rule 133 for one item: `orders` are those that use and make items that can become each other. */
export const circlesOf = (orders: Making[], item: string): Circles => {
  const days = new Set(orders.flatMap(({ used }) => used.filter((some) => some.item === item && some.quantity < 0n).map(({ day }) => day)));
  const onDay = new Map([...days].map((day) => [day, orders.filter(({ made, used }) => made.some((some) => some.day === day) && used.some((some) => some.day === day))]));
  const known = new Map<string, Set<string>>();
  const changes = new Map<string, { on: string; day: string }>();
  for (const [day, some] of onDay)
    for (const { made, used } of some)
      for (const { day: at, reversed } of [...made, ...used]) if (at === day) for (const on of [at, reversed]) if (on) changes.set(`${on} ${day}`, { on, day });
  return {
    used, close,
    changes: [...changes.values()],
    of(day, on) {
      const key = `${day} ${on}`;
      if (!known.has(key)) {
        const some = (onDay.get(day) ?? []).filter(({ made }) => made.some((one) => one.day === day && counts(one, on))).map((order) => ({ ...order, items: usedOn(order.used, day, on) }));
        // Everything that becomes the item on that day, the item itself first.
        const becomes = new Set([item]);
        for (let more = true; more;) {
          const size = becomes.size;
          for (const { product, items } of some) if (becomes.has(product)) for (const one of items) becomes.add(one);
          more = becomes.size > size;
        }
        known.set(key, new Set(some.filter(({ product, items }) => items.has(item) && becomes.has(product)).map(({ id }) => id)));
      }
      return known.get(key)!;
    },
  };
};

/**
 * Rule 131, *An order that used what it had made*: whether an order used, on a later day than that of its first report, an item that can carry it on the day of that use. What it made would have to carry its own cost,
 * without end, so it keeps the expected one. `orders`: every order that can have a part in that.
 */
export const usesItsOwn = (orders: Making[]) => {
  const known = new Map<string, boolean>();
  const inForce = new Map<string, { id: string; product: string; made: string[]; uses: { item: string; day: string }[] }[]>();
  const on_day = (on: string) => {
    // Of a circle with many orders all days together would be too much.
    if (inForce.size > 50 && !inForce.has(on)) inForce.clear();
    if (!inForce.has(on))
      inForce.set(on, orders.map(({ id, product, made, used }) => ({
        id, product, made: made.filter((some) => counts(some, on)).map(({ day }) => day),
        // What was brought back whole counts as if it had never been there.
        uses: byBatch(used.filter((some) => counts(some, on))).filter((some) => sum(some.map(({ quantity }) => quantity)) !== 0n)
          .flatMap((some) => [...new Set(some.filter(({ quantity }) => quantity < 0n).map(({ day }) => day))].filter((day) => usedOn(some, day, on).size).map((day) => ({ item: some[0].item, day }))),
      })));
    return inForce.get(on)!;
  };
  return (id: string, on: string) => {
    const key = `${id} ${on}`;
    if (known.has(key)) return known.get(key)!;
    const all = on_day(on);
    const own = all.find((order) => order.id === id);
    const first = own?.made.slice().sort()[0];
    let answer = false;
    if (own && first && own.uses.some(({ day }) => day > first)) {
      /** By the item, the day from which it can carry the order. */
      const since = new Map([[own.product, first]]);
      for (let more = true; more;) {
        more = false;
        for (const { id: other, product, made, uses } of all) {
          if (other === id || !uses.some(({ item, day }) => since.has(item) && since.get(item)! <= day)) continue;
          const [then] = made.slice().sort();
          if (!then || since.get(product)! <= then) continue;
          since.set(product, then);
          more = true;
        }
      }
      answer = own.uses.some(({ item, day }) => day > first && since.get(item)! <= day);
    }
    known.set(key, answer);
    return answer;
  };
};
