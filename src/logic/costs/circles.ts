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
  /** Whether it is a line that a conversion brought in: lines-of-conversions.ts. */
  conversion?: boolean;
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
        known.set(key, new Set(some.filter(({ product, items, conversion }) => !conversion && items.has(item) && becomes.has(product)).map(({ id }) => id)));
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
    /** The days from which it holds and from which it holds no more. None when it never does. `without`: rows of reports that count for nothing. With fewer reports it holds for no other orders and from no earlier day. */
    turnings(id: string, without?: Set<string>): Turning[] {
      if (!known.has(id) || without?.size) {
        const since = couldEver(id);
        // It cannot hold before the first of its later uses of something that can ever carry it.
        const from = since && all.get(id)!.used.filter(({ item, day, quantity }) => quantity < 0n && day > ever.get(id)!.first! && since.get(item)! <= day).map(({ day }) => day).sort()[0];
        const orders = since ? [...between(ever.get(id)!, since, ever)].map((one) => all.get(one)!) : [];
        if (without?.size) return since ? turningsOf(id, from!, orders.map((one) => ({ ...one, made: one.made.filter(({ row }) => !without.has(row)) }))) : [];
        known.set(id, since ? turningsOf(id, from!, orders) : []);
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

/**
 * Day by day, with what is dated through it. A day on which nothing is reversed or comes back can only let more items carry the order: then only the orders with something of that day are looked at, and none once it holds. In a
 * circle of hundreds of orders that is what keeps the job from going through all of them for every day of each.
 */
const turningsOf = (id: string, from: string, orders: Making[]): Turning[] => {
  const on_day = new Map<string, Making[]>();
  const ends = new Set<string>();
  for (const order of orders) {
    const days = new Set<string>();
    for (const some of [order.made, order.used]) for (const { day, reversed } of some) {
      days.add(day);
      if (reversed) days.add(reversed) && ends.add(reversed);
    }
    for (const { day, quantity } of order.used) if (quantity > 0n) ends.add(day);
    for (const day of days) (on_day.get(day) ?? on_day.set(day, []).get(day)!).push(order);
  }
  type State = { id: string; product: string; first: string | undefined; uses: { item: string; day: string }[] };
  const states = new Map<string, State>();
  const bring = ({ id, product, made, used }: Making, on: string) => {
    const state = {
      id, product, first: made.filter((some) => counts(some, on)).map(({ day }) => day).sort()[0],
      // What was brought back whole counts as if it had never been there, also where more came back than had left by then.
      uses: byBatch(used.filter((some) => counts(some, on))).filter((some) => sum(some.map(({ quantity }) => quantity)) < 0n)
        .flatMap((some) => [...new Set(some.filter(({ quantity }) => quantity < 0n).map(({ day }) => day))].filter((day) => usedOn(some, day, on).size).map((day) => ({ item: some[0].item, day }))),
    };
    states.set(id, state);
    return state;
  };
  /** By the item, the day from which it can carry the order. */
  let since = new Map<string, string>();
  const carry = (some: Iterable<State>) => {
    let more = false;
    for (const { id: other, product, first, uses } of some) {
      if (other === id || !first || since.get(product)! <= first || !uses.some(({ item, day }) => since.get(item)! <= day)) continue;
      since.set(product, first);
      more = true;
    }
    return more;
  };
  const found: Turning[] = [];
  let keeps = false;
  let begun = false;
  for (const on of [...on_day.keys()].sort()) {
    const changed = on_day.get(on)!.map((order) => bring(order, on));
    if (on < from) continue;
    const anew = !begun || ends.has(on) || changed.some((state) => state.id === id);
    begun = true;
    if (keeps && !anew) continue;
    const own = states.get(id)!;
    if (anew) since = new Map(own?.first ? [[own.product, own.first]] : []);
    if (carry(anew ? states.values() : changed)) while (carry(states.values()));
    const holds = Boolean(own?.first && own.uses.some(({ item, day }) => day > own.first! && since.get(item)! <= day));
    if (holds !== keeps) found.push({ day: on, keeps: (keeps = holds) });
  }
  return found;
};
