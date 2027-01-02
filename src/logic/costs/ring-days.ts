import { divided, shared, sum } from '../amounts.js';
import {
  add, backAt, backFromOrder, cameBack, cameWith, changedBy, converts, goesBackAt, goesBackTo, holdsOn, inForceOn, least, none, part, shareOut, size, startOf, tellsCost, type Conv, type Day, type Joining, type Pool, type Row, type Undone, type Unit,
} from './average-days.js';
import { grouped } from './reading.js';
import { averagesOf } from './ring.js';

/**
 * Rule 365 of docs/stages/07/design.md: in which order the items of a day are valued when conversions join them, and the items of a ring at once. average-days.ts values the days, and calls this. ⛔ It does not import
 * it: what reads one item only would carry it along.
 */

const itemOf = (row: Row) => row.into!.item;
/** What is left without these rows, which leave at these amounts. */
const less = (from: Pool, rows: Map<Row, bigint>): Pool => ({ quantity: from.quantity + sum([...rows.keys()].map(({ quantity }) => quantity)), amount: from.amount - sum([...rows.values()]) });

/**
 * A part of what a row brought in. `at_once`: it goes back to the supplier on the day it came, and the rest of the row does not. `of`: what it undid of a line with which work orders of a circle had used the item.
 * `given_back`: what a work order used and gave back on the day, which the day's average is worked out without (rule 133 of docs/stages/04/design.md).
 */
interface Part { row: Row; quantity: bigint; at_once?: boolean; of?: Undone; given_back?: boolean }
/** Notes at what a part that goes back came in. */
const cameAt = ({ row, at_once }: Part, some: Pool) => {
  if (at_once) row.gone_at_once = { ...some };
  else add(row.gone, some);
};
/**
 * What comes in on the day, by the two steps of rule 78, but what the conversions of the ring bring. Three things wait for its average, because each has to cancel with a line that leaves the same day: `late` has what came
 * back on the day it left, what was reversed or returned on the day it came, and what a conversion brought that was reversed on its own day. What work orders of a circle used is taken off first (rule 133 of
 * docs/stages/04/design.md).
 */
const comesIn = (day: Day, on: string, all: Map<string, Row>, ring: Set<Conv>) => {
  const holds = holdsOn(on);
  const { circle, start } = startOf(day, on);
  const own = { ...start }; // rule 78, first step: without anything that comes in at the average, and without what was added to a line that keeps goods without a cost
  const whole = { ...start };
  const [kept, undone, late, reconverted] = [[], [], [], []] as [Part[], Part[], Part[], Part[]];
  const worth = new Map<Row, Pool>();
  const undid = grouped((circle ?? []).flatMap(({ undone_by }) => undone_by), ({ row }) => row.id);
  const cancels = (row: Row, quantity: bigint, how: Pick<Part, 'at_once' | 'given_back'> = {}) => {
    const lines = (undid.get(row.id) ?? []).map((of): Part => ({ row, quantity: of.quantity, of }));
    const rest = quantity - sum(lines.map((line) => line.quantity));
    late.push(...lines, ...(rest || !lines.length ? [{ row, quantity: rest, ...how }] : []));
  };
  let tells = start.quantity > 0n && !day.opening.tells_none;
  const gone = new Map(day.rows.map((row) => [row, [row.gone, row.gone_at_once]]));
  for (const row of day.rows) {
    worth.set(row, none());
    Object.assign(row, { gone: none(), gone_at_once: null, off: 0n, free: 0n });
    if (row.quantity < 0n || (row.conv && ring.has(row.conv))) continue;
    row.converted = converts(row, on);
    for (const pool of [own, whole]) {
      add(pool, row.price);
      add(pool, row.converted);
      pool.amount += row.added;
    }
    tells ||= row.price.quantity > 0n || tellsCost(row);
    const left = all.get(goesBackTo(row) ?? '');
    const open = row.quantity - row.price.quantity - row.converted.quantity;
    if (row.reversed && row.reversed <= on) {
      if (row.reversed === row.day || left?.day === row.day) cancels(row, open);
      else if (row.conv) reconverted.push({ row, quantity: open });
      else if (cameBack(row)) {
        const { at_once } = backFromOrder(row, (other) => other === row || holds(other));
        if (at_once) late.push({ row, quantity: at_once });
        undone.push({ row, quantity: open - at_once });
      } else undone.push({ row, quantity: open });
    } else if (left && left.day === row.day) cancels(row, open, { given_back: left.for_order });
    else if (left || cameBack(row)) {
      const { earlier: back, at_once } = left ? { earlier: { quantity: open, amount: backAt(left, row, holds) }, at_once: 0n } : backFromOrder(row, holds);
      worth.set(row, back);
      add(own, back);
      add(whole, back);
      tells ||= back.quantity > 0n;
      if (left) continue;
      cancels(row, at_once, { given_back: true });
      undone.push({ row, quantity: open - back.quantity - at_once });
    } else {
      const sent = (some: Row[]) => sum(some.map(({ quantity }) => -quantity));
      const back = row.back.filter(holds);
      const gone = least(sent(back), open); // both are never above what is open, but while a posting is only half to be seen
      const at_once = least(sent(back.filter((other) => other.day === row.day)), gone);
      kept.push({ row, quantity: open - gone });
      if (open > gone) own.amount -= row.added;
      if (at_once) cancels(row, at_once, { at_once: true });
      undone.push({ row, quantity: gone - at_once });
    }
  }
  /** Each by itself, at an average that none of them changes. */
  const comeIn = (some: Part[], average: Pool) => {
    const at = average.quantity > 0n ? average : day.known;
    const amounts = some.map(({ quantity }) => (at && quantity > 0n ? part(quantity, at) : 0n));
    some.forEach((one, i) => comeInAt(one, amounts[i]));
    return at ? amounts : null;
  };
  const comeInAt = ({ row, quantity }: Part, amount: bigint) => {
    add(worth.get(row)!, { quantity, amount });
    add(whole, { quantity, amount });
  };
  const amounts_in = comeIn(kept, own);
  const told = own.quantity > 0n ? tells : day.known !== null && !day.known.tells_none;
  tells ||= kept.some(({ quantity }) => quantity > 0n);
  for (const { row } of [...undone, ...late, ...reconverted]) row.missing = none();
  kept.forEach(({ row, quantity }, i) => {
    row.missing = row.listed === 'always' || !amounts_in || (row.listed === 'when_nothing_there' && !told && amounts_in[i] === 0n) ? { quantity, amount: amounts_in?.[i] ?? 0n } : none();
  });
  // Rule 370 of docs/stages/07/design.md: what a conversion brought that was reversed later stays at what it was worth on the day before that, when nothing else was there on its day but what the ring brought.
  if (whole.quantity > 0n) undone.push(...reconverted);
  else
    for (const one of reconverted) {
      tells = true;
      comeInAt(one, one.row.frozen);
      one.row.gone = { quantity: one.quantity, amount: one.row.frozen };
    }
  const before_undone = { ...whole };
  const amounts_undone = comeIn(undone, before_undone);
  if (before_undone.quantity <= 0n && day.known && !day.known.tells_none) tells ||= undone.some(({ quantity }) => quantity > 0n);
  undone.forEach(({ row, quantity }, i) => add(row.gone, { quantity, amount: amounts_undone?.[i] ?? 0n }));
  return { whole, worth, late, gone, circle, tells };
};
type CameIn = ReturnType<typeof comesIn>;

/** Rule 77, *What goes back*: the rows that take back what came in, and at what. `earlier`: only what came on an earlier day. */
const goingBack = (day: Day, on: string, all: Map<string, Row>, earlier = false) => {
  const holds = holdsOn(on);
  return new Map(day.rows.flatMap((row) => {
    const amount = earlier && all.get(cameWith(row) ?? '')?.day === day.day ? null : goesBackAt(row, all, holds);
    return amount === null ? [] : [[row, amount] as const];
  }));
};

/** What leaves: `back` at what it came in at, and `fixed`, the lines into conversions of the ring, at what they take. The others share the rest. */
const goesOut = (day: Day, on: string, { whole, worth, gone, circle, tells }: CameIn, back: Map<Row, bigint>, fixed: Map<Row, bigint>, given_back: Pool) => {
  const rest = less(whole, back);
  const average = { ...(rest.quantity > given_back.quantity ? rest : whole) };
  add(average, given_back, -1n);
  day.whole = { ...average, ...(!tells && { tells_none: true }) };
  const used = new Set(circle?.map(({ row }) => row));
  const others = day.rows.filter((row) => row.quantity < 0n && !back.has(row) && !fixed.has(row) && !used.has(row));
  day.beside_ring = less(rest, fixed);
  const amounts = shareOut(day.beside_ring, others.map(({ quantity }) => [-quantity]));
  // ⛔ Only now: what was used and given back is among the others, and takes its share. The expected cost of an order (rule 130) is worked out without it, as the day's average is.
  add(day.beside_ring, given_back, -1n);
  const out = new Map([...back, ...fixed, ...others.map((row, i) => [row, amounts[i]] as const)]);
  for (const [row, amount] of out) worth.set(row, { quantity: row.quantity, amount: -amount });
  for (const { row, amount, free, undone_by } of circle ?? []) {
    worth.set(row, { quantity: row.quantity, amount: -amount - sum(undone_by.map((some) => some.amount)) });
    row.free = free;
  }
  day.closing = { ...less(whole, out), ...(!tells && { tells_none: true }) };
  return changedBy(worth, gone, on);
};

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
  const outer = new Map(ring.map((conv) => [conv, sum(conv.out.filter((row) => !place.has(itemOf(row))).map(({ average }) => -average.amount))]));
  const byItem = (some: { item: string; count: bigint }[]) => [...grouped(some.filter(({ item }) => place.has(item)), ({ item }) => item)].map(([item, of]) => ({ item: place.get(item)!, count: sum(of.map(({ count }) => count)) }));
  const equations = ring.map((conv) => ({
    gave: byItem(conv.out.map((row) => ({ item: itemOf(row), count: -row.quantity }))).map(({ item, count }) => ({ item, quantity: count })),
    fixed: outer.get(conv)!,
    gets: byItem(conv.in.map(({ row, weight }) => ({ item: itemOf(row), count: weight }))).map(({ item, count }) => ({ item, weight: count })), weights: sum(conv.in.map(({ weight }) => weight)),
  }));
  const takes = new Map<Row, bigint>();
  const worthOf = (conv: Conv) => outer.get(conv)! + sum(conv.out.map((row) => takes.get(row) ?? 0n));
  const share = (conv: Conv) => { conv.shares = shared(worthOf(conv), conv.in.map(({ weight }) => weight)); };
  const at = new Map(ring.flatMap((conv) => conv.in.map(({ row }, i) => [row, i] as const)));
  const cameIn = (i: number) => sum(lines_in[i].map((row) => row.conv!.shares![at.get(row)!]));

  // *What goes back* of goods that came on an earlier day leaves before the ring is solved, but from an item of which nothing would be left then but what goes round.
  const earlier = days.map((day) => goingBack(day, on, all, true));
  const stays = days.map((_, i) => less(own[i].whole, earlier[i]).quantity <= 0n);
  const without = own.map(({ late }) => late.map(({ row }) => row.gone));
  const solved = () => {
    const averages = averagesOf(own.map(({ whole }, i) => {
      const { quantity, amount } = stays[i] ? whole : less(whole, earlier[i]);
      return { quantity: quantity + came[i], amount };
    }), equations);
    const worth = (i: number, quantity: bigint) => (averages ? divided(quantity * averages[i].over, averages[i].under) : 0n);
    const late = own.map((some, i) => some.late.map(({ quantity }) => ({ quantity, amount: worth(i, quantity) })));
    own.forEach((some, i) => some.late.forEach(({ row }, k) => { row.gone = { ...without[i][k] }; }));
    own.forEach((some, i) => some.late.forEach((part, k) => cameAt(part, late[i][k])));
    const back = days.map((day, i) => new Map([...goingBack(day, on, all)].filter(([row]) => !stays[i] || !earlier[i].has(row))));
    // What each item had, without what the ring brings it and what its lines into the ring take.
    const had = own.map(({ whole, late: parts }, i) => {
      const all_in = { ...whole };
      // What undid a line of a work order of the circle leaves with that line at the same amount.
      late[i].forEach((some, k) => { if (parts[k].of) parts[k].of.amount = some.amount; else add(all_in, some); });
      return all_in;
    });
    lines_out.forEach((some, i) => shared(worth(i, went[i]), some.map(({ quantity }) => -quantity)).forEach((amount, k) => takes.set(some[k], amount)));
    ring.forEach(share);
    putRight(had.map((all_in, i) => less(all_in, back[i])), !averages);
    return { averages, late, back, had };
  };
  /** Cents that the lines of an item into the ring have to take more, or less. In an empty ring that is everything that its items had from elsewhere. */
  const putRight = (rest: Pool[], empty: boolean) => {
    const wrong = (i: number) => {
      const left = rest[i].amount + cameIn(i) - sum(lines_out[i].map((row) => takes.get(row)!));
      return empty || rest[i].quantity + came[i] - went[i] <= 0n || left < 0n ? left : 0n;
    };
    /** Answers the conversions that are worth something else then. */
    const take = (i: number, by: bigint) => {
      const touched: Conv[] = [];
      if (by > 0n) {
        const last = lines_out[i].at(-1)!;
        takes.set(last, takes.get(last)! + by);
        return [last.conv!];
      }
      for (const row of [...lines_out[i]].reverse()) {
        if (by === 0n) break;
        const fewer = least(takes.get(row)!, -by);
        if (fewer <= 0n) continue;
        takes.set(row, takes.get(row)! - fewer);
        by += fewer;
        touched.push(row.conv!);
      }
      return touched;
    };
    for (let round = 0, any = !empty; any && round < days.length; round++) {
      any = false;
      days.forEach((_, i) => {
        const by = wrong(i);
        if (by === 0n) return;
        any = true;
        take(i, by).forEach(share);
      });
    }
    // What is left even then.
    days.forEach((_, i) => { if (wrong(i) !== 0n) take(i, wrong(i)); });
  };

  let now = solved();
  for (;;) {
    // Where the equations have not one answer, because all else goes round, everything that goes back stays in, from every item. Otherwise it does from all items of which goods would stay without a value.
    const more = days.flatMap((_, i) => (!stays[i] && earlier[i].size && (!now.averages || now.averages[i].over <= 0n || now.had[i].amount + cameIn(i) <= sum([...now.back[i].values()])) ? [i] : []));
    if (!more.length) break;
    for (const i of more) stays[i] = true;
    now = solved();
  }

  // Rule 78: what the ring makes of nothing but goods that tell no cost tells none either, unless it is worth something.
  for (let more = true; more;) {
    more = false;
    for (const conv of ring) {
      const told = worthOf(conv) > 0n || conv.out.some((row) => (place.has(itemOf(row)) ? own[place.get(itemOf(row))!].tells : !row.into!.whole.tells_none));
      for (const { row, weight } of conv.in) if (place.has(itemOf(row)) && (told || weight === 0n) && !own[place.get(itemOf(row))!].tells) more = own[place.get(itemOf(row))!].tells = true;
    }
  }

  unit.empty = !now.averages;
  return days.flatMap((day, i) => {
    const given_back = none();
    own[i].late.forEach((some, k) => {
      add(own[i].worth.get(some.row)!, now.late[i][k]);
      if (some.given_back) add(given_back, now.late[i][k]);
    });
    own[i].whole = now.had[i];
    for (const row of lines_in[i]) {
      row.converted = { quantity: row.quantity, amount: row.conv!.shares![at.get(row)!] };
      row.missing = none();
      add(own[i].whole, row.converted);
    }
    const changed = goesOut(day, on, own[i], now.back[i], new Map(lines_out[i].map((row) => [row, takes.get(row)!])), given_back);
    // Rule 365: a day on which an item was in an empty ring has no average.
    if (unit.empty) Object.assign(day, { whole: none(), beside_ring: null });
    return changed;
  });
};

/** An item after those it was converted from. What came in at a share of 0 waits for nothing, and a reversed conversion joins nothing. */
export const planOf = (days: Day[], convs: Conv[], on: string): Unit[] => {
  const place = new Map(days.map((day, i) => [day.item, i]));
  const force = convs.filter((conv) => inForceOn(conv, on));
  const edges = days.map(() => new Set<number>());
  for (const conv of force)
    for (const a of conv.out) for (const { row: b, weight } of conv.in) if (weight > 0n && place.has(itemOf(a)) && place.has(itemOf(b))) edges[place.get(itemOf(a))!].add(place.get(itemOf(b))!);
  // The components come with those that something leads to first, so the other way round each stands after those it was converted from.
  return componentsOf(edges).reverse().map((some): Unit => {
    if (some.length === 1) return { days: [days[some[0]]], ring: [] };
    const its = new Set(some.map((i) => days[i].item));
    const ring = force.filter((conv) => conv.out.some((row) => its.has(itemOf(row))) && conv.in.some(({ row, weight }) => weight > 0n && its.has(itemOf(row))));
    // The items in the order in which they first stand on a line of its conversions.
    const order = [...new Set(ring.flatMap((conv) => conv.lines.map(itemOf)))].filter((item) => its.has(item));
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
