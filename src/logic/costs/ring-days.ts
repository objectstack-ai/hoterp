import { divided, shared, sum } from '../amounts.js';
import { add, comesIn, goesOut, inForceOn, least, none, size, type Conv, type Day, type Joining, type Row, type Unit } from './average-days.js';
import { grouped } from './reading.js';
import { averagesOf } from './ring.js';

/**
 * Rule 365 of docs/stages/07/design.md: in which order the items of a day are valued when conversions join them, and the items of a ring at once. average-days.ts values the days, and calls this. ⛔ It does not import
 * it: what reads one item only would carry it along.
 */

/** Rule 365: the items of a ring at once. Answers the rows whose value changed. */
export const workOutRing = (unit: Unit, on: string, all: Map<string, Row>) => {
  const { days, ring } = unit;
  const its = new Set(ring);
  const place = new Map(days.map((day, i) => [day.item, i]));
  const own = days.map((day) => comesIn(day, on, all, its));
  const lines_in = days.map((day) => day.rows.filter((row) => row.conv && row.quantity > 0n && its.has(row.conv)));
  const lines_out = days.map((day) => day.rows.filter((row) => row.conv && row.quantity < 0n && its.has(row.conv)));
  lines_in.forEach((some, i) => { own[i].whole.amount += sum(some.map((row) => row.added)); });
  const [came, went] = [lines_in, lines_out].map((lines) => lines.map((some) => sum(some.map(({ quantity }) => size(quantity)))));
  const outer = new Map(ring.map((conv) => [conv, sum(conv.out.filter(({ item }) => !place.has(item)).map(({ average }) => -average.amount))]));
  const byItem = (some: { item: string; count: bigint }[]) => [...grouped(some.filter(({ item }) => place.has(item)), ({ item }) => item)].map(([item, of]) => ({ item: place.get(item)!, count: sum(of.map(({ count }) => count)) }));
  const averages = averagesOf(own.map(({ whole }, i) => ({ quantity: whole.quantity + came[i], amount: whole.amount })), ring.map((conv) => ({
    gave: byItem(conv.out.map(({ item, quantity }) => ({ item, count: -quantity }))).map(({ item, count }) => ({ item, quantity: count })),
    fixed: outer.get(conv)!,
    gets: byItem(conv.in.map(({ row, weight }) => ({ item: row.item, count: weight }))).map(({ item, count }) => ({ item, weight: count })), weights: sum(conv.in.map(({ weight }) => weight)),
  })));

  unit.empty = !averages;
  own.forEach(({ whole, worth, late }, i) => {
    for (const { row, quantity } of late) {
      const some = { quantity, amount: averages ? divided(quantity * averages[i].over, averages[i].under) : 0n };
      add(worth.get(row)!, some);
      add(whole, some);
    }
  });
  const takes = new Map<Row, bigint>();
  const worthOf = (conv: Conv) => outer.get(conv)! + sum(conv.out.map((row) => takes.get(row) ?? 0n));
  const share = (conv: Conv) => { conv.shares = shared(worthOf(conv), conv.in.map(({ weight }) => weight)); };
  const at = new Map(ring.flatMap((conv) => conv.in.map(({ row }, i) => [row, i] as const)));
  const cameIn = (i: number) => sum(lines_in[i].map((row) => row.conv!.shares![at.get(row)!]));
  lines_out.forEach((some, i) => shared(averages ? divided(went[i] * averages[i].over, averages[i].under) : 0n, some.map(({ quantity }) => -quantity)).forEach((amount, k) => takes.set(some[k], amount)));
  ring.forEach(share);
  const all_out = (i: number) => sum(lines_out[i].map((row) => takes.get(row)!));
  /** By how much the lines of an item into the ring have to take more, or less. */
  const wrong = (i: number) => {
    const left = own[i].whole.amount + cameIn(i) - all_out(i);
    return !averages || own[i].whole.quantity + came[i] - went[i] <= 0n || left < 0n ? left : 0n;
  };
  /** Puts it right, and answers the conversions that are worth something else then. */
  const putRight = (i: number, by: bigint) => {
    const touched: Conv[] = [];
    if (by > 0n) {
      const last = lines_out[i].at(-1)!;
      takes.set(last, takes.get(last)! + by);
      return [last.conv!];
    }
    for (const row of [...lines_out[i]].reverse()) {
      if (by === 0n) break;
      const less = least(takes.get(row)!, -by);
      if (less <= 0n) continue;
      takes.set(row, takes.get(row)! - less);
      by += less;
      touched.push(row.conv!);
    }
    return touched;
  };
  if (averages)
    for (let round = 0; round < days.length; round++) {
      let any = false;
      days.forEach((_, i) => {
        const by = wrong(i);
        if (by === 0n) return;
        any = true;
        putRight(i, by).forEach(share);
      });
      if (!any) break;
    }
  // What is left even then, and in an empty ring everything that its items had from elsewhere.
  days.forEach((_, i) => { if (wrong(i) !== 0n) putRight(i, wrong(i)); });

  return days.flatMap((day, i) => {
    for (const row of lines_in[i]) {
      row.converted = { quantity: row.quantity, amount: row.conv!.shares![at.get(row)!] };
      row.missing = none();
      add(own[i].whole, row.converted);
    }
    return goesOut(day, on, own[i], new Map(lines_out[i].map((row) => [row, takes.get(row)!])));
  });
};

/** An item after those it was converted from. What came in at a share of 0 waits for nothing, and a reversed conversion joins nothing. */
export const planOf = (days: Day[], convs: Conv[], on: string): Unit[] => {
  const place = new Map(days.map((day, i) => [day.item, i]));
  const force = convs.filter((conv) => inForceOn(conv, on));
  const edges = days.map(() => new Set<number>());
  for (const conv of force)
    for (const a of conv.out) for (const { row: b, weight } of conv.in) if (weight > 0n && place.has(a.item) && place.has(b.item)) edges[place.get(a.item)!].add(place.get(b.item)!);
  // The components come with those that something leads to first, so the other way round each stands after those it was converted from.
  return componentsOf(edges).reverse().map((some): Unit => {
    if (some.length === 1) return { days: [days[some[0]]], ring: [] };
    const its = new Set(some.map((i) => days[i].item));
    const ring = force.filter((conv) => conv.out.some((row) => its.has(row.item)) && conv.in.some(({ row, weight }) => weight > 0n && its.has(row.item)));
    // The items in the order in which they first stand on a line of its conversions.
    const order = [...new Set(ring.flatMap((conv) => conv.lines.map((row) => row.item)))].filter((item) => its.has(item));
    return { days: order.map((item) => days[place.get(item)!]), ring };
  });
};

/** The strongly connected components of a graph: Tarjan's, which finds each after all those that it leads to. */
const componentsOf = (edges: Set<number>[]) => {
  const [seen, low, stack, found] = [new Map<number, number>(), new Map<number, number>(), [] as number[], [] as number[][]];
  const waits = new Set<number>();
  const visit = (start: number) => {
    // Without calling itself, because items can be converted one into the next by the hundred.
    const path = [{ at: start, next: edges[start].values() }];
    const enter = (at: number) => {
      seen.set(at, seen.size);
      low.set(at, seen.get(at)!);
      stack.push(at);
      waits.add(at);
    };
    enter(start);
    while (path.length) {
      const { at, next } = path[path.length - 1];
      const { value: to, done } = next.next();
      if (!done) {
        if (!seen.has(to)) {
          enter(to);
          path.push({ at: to, next: edges[to].values() });
        } else if (waits.has(to)) low.set(at, Math.min(low.get(at)!, seen.get(to)!));
        continue;
      }
      path.pop();
      if (path.length) low.set(path[path.length - 1].at, Math.min(low.get(path[path.length - 1].at)!, low.get(at)!));
      if (low.get(at) !== seen.get(at)) continue;
      const own = stack.splice(stack.indexOf(at));
      for (const one of own) waits.delete(one);
      found.push(own);
    }
  };
  edges.forEach((_, at) => { if (!seen.has(at)) visit(at); });
  return found;
};

export const JOINING: Joining = { planOf, workOutRing };
