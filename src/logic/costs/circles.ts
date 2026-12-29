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

/** Whether an order is kept from being settled, from a day on. */
export interface Turning {
  day: string;
  keeps: boolean;
}
/** What an order did as far as it ever counted: the day of its first report, and by item the last day on which it used that. */
const everOf = ({ id, product, made, used }: Making) => {
  const last = new Map<string, string>();
  for (const { item, day, quantity } of used) if (quantity < 0n && !(last.get(item)! >= day)) last.set(item, day);
  return { id, product, first: made.map(({ day }) => day).sort()[0], last };
};
type Ever = ReturnType<typeof everOf>;

/**
 * Rule 131, *An order that used what it had made*: whether an order used, on a later day than that of its first report, an item that can carry it on the day of that use. What it made would have to carry its own cost,
 * without end, so it keeps the expected one. `orders`: every order that can have a part in that.
 *
 * Of thousands of orders in a circle nearly all are told at once that it never holds for them, by the days alone: a document that is reversed or brought back can only end it. For the others the documents are gone through
 * day by day, and only those of the orders that can lie between what one made and what it used.
 */
export const usesItsOwn = (orders: Making[]) => {
  const all = new Map(orders.map((order) => [order.id, order]));
  const ever = new Map(orders.map((order) => [order.id, everOf(order)]));
  const carried = carriedBy([...ever.values()].filter(({ first }) => first));
  const known = new Map<string, Turning[]>();
  const couldEver = (id: string) => {
    const own = ever.get(id);
    if (!own?.first || ![...own.last.values()].some((day) => day > own.first!)) return null;
    const since = carried(own);
    return [...own.last].some(([item, day]) => day > own.first! && since.get(item)! <= day) ? since : null;
  };
  return {
    /** Whether it can hold on any day, whatever is reversed. */
    could: (id: string) => couldEver(id) !== null,
    /** The days from which it holds and from which it holds no more. None when it never does. */
    turnings(id: string): Turning[] {
      if (!known.has(id)) {
        const since = couldEver(id);
        // It cannot hold before the first of its later uses of something that can ever carry it.
        const from = since && all.get(id)!.used.filter(({ item, day, quantity }) => quantity < 0n && day > ever.get(id)!.first! && since.get(item)! <= day).map(({ day }) => day).sort()[0];
        known.set(id, since ? turningsOf(id, from!, [...between(ever.get(id)!, since, ever)].map((one) => all.get(one)!)) : []);
      }
      return known.get(id)!;
    },
  };
};

/** By the item, the first day from which it can ever carry an order. */
const carriedBy = (orders: Ever[]) => {
  /** By an item that was used and what was made of it, the orders that did, those that used it last first. With each: which two of them and of those before it began to make first. */
  const uses = new Map<string, Map<string, { last: string; first: Ever; next: Ever | null }[]>>();
  const users = grouped(orders.flatMap((order) => [...order.last].map(([item, last]) => ({ item, last, order }))), ({ item, order }) => `${item} ${order.product}`);
  for (const some of users.values()) {
    const [{ item, order: { product } }] = some;
    const those: { last: string; first: Ever; next: Ever | null }[] = [];
    for (const { last, order } of some.sort((a, b) => (a.last > b.last ? -1 : a.last < b.last ? 1 : 0))) {
      const before = those.at(-1);
      if (!before) those.push({ last, first: order, next: null });
      else if (order.first! < before.first.first!) those.push({ last, first: order, next: before.first });
      else those.push({ last, first: before.first, next: before.next && before.next.first! <= order.first! ? before.next : order });
    }
    if (!uses.has(item)) uses.set(item, new Map());
    uses.get(item)!.set(product, those);
  }
  return (own: Ever) => {
    const since = new Map([[own.product, own.first!]]);
    for (let items = [own.product]; items.length;) {
      const more: string[] = [];
      for (const item of items)
        for (const [product, those] of uses.get(item) ?? []) {
          // Of those that used it on that day or later: the last one in the list knows who began first.
          let [low, high] = [0, those.length];
          while (low < high) {
            const middle = (low + high) >> 1;
            if (those[middle].last >= since.get(item)!) low = middle + 1;
            else high = middle;
          }
          const found = those[low - 1];
          const then = (found?.first.id === own.id ? found.next : found?.first)?.first;
          if (!then || since.get(product)! <= then) continue;
          since.set(product, then);
          more.push(product);
        }
      items = more;
    }
    return since;
  };
};

/** The orders that can lie between what an order made and what it used later: which used something that can carry it, and made something of which it, or another one of them, used some after that. */
const between = (own: Ever, since: Map<string, string>, ever: Map<string, Ever>) => {
  const after = [...ever.values()].filter(({ id, first, last }) => id !== own.id && first && [...last].some(([item, day]) => since.get(item)! <= day));
  /** By the item, the last day on which one of them used it. */
  const until = new Map([...own.last].filter(([, day]) => day > own.first!));
  const found = new Set([own.id]);
  for (let more = true; more;) {
    more = false;
    for (const { id, product, first, last } of after) {
      if (found.has(id) || !(first! <= until.get(product)!)) continue;
      found.add(id);
      more = true;
      for (const [item, day] of last) if (!(until.get(item)! >= day)) until.set(item, day);
    }
  }
  return found;
};

/** Day by day, with what is dated through it. */
const turningsOf = (id: string, from: string, orders: Making[]): Turning[] => {
  const holdsOn = (on: string) => {
    const all = orders.map(({ id, product, made, used }) => ({
      id, product, first: made.filter((some) => counts(some, on)).map(({ day }) => day).sort()[0],
      // What was brought back whole counts as if it had never been there.
      uses: byBatch(used.filter((some) => counts(some, on))).filter((some) => sum(some.map(({ quantity }) => quantity)) !== 0n)
        .flatMap((some) => [...new Set(some.filter(({ quantity }) => quantity < 0n).map(({ day }) => day))].filter((day) => usedOn(some, day, on).size).map((day) => ({ item: some[0].item, day }))),
    }));
    const own = all.find((order) => order.id === id)!;
    if (!own.first || !own.uses.some(({ day }) => day > own.first!)) return false;
    /** By the item, the day from which it can carry the order. */
    const since = new Map([[own.product, own.first]]);
    for (let more = true; more;) {
      more = false;
      for (const { id: other, product, first, uses } of all) {
        if (other === id || !first || since.get(product)! <= first || !uses.some(({ item, day }) => since.get(item)! <= day)) continue;
        since.set(product, first);
        more = true;
      }
    }
    return own.uses.some(({ item, day }) => day > own.first! && since.get(item)! <= day);
  };
  const days = new Set(orders.flatMap(({ made, used }) => [...made, ...used].flatMap(({ day, reversed }) => (reversed ? [day, reversed] : [day]))));
  const found: Turning[] = [];
  for (const day of [...days].filter((one) => one >= from).sort()) {
    const keeps = holdsOn(day);
    if (keeps !== Boolean(found.at(-1)?.keeps)) found.push({ day, keeps });
  }
  return found;
};
