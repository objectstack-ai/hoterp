import { divided, shared, sum } from '../amounts.js';
import { grouped } from './reading.js';

/**
 * The average of an item, day by day: rules 73 and 77 to 79 of docs/stages/03/design.md. It works with what average.ts has read, and reads nothing itself.
 *
 * What goods are worth depends on the day on which one asks: a price that a bill of today corrects does not change what the stock was worth last week. So every day on which something about the item is dated is taken
 * in turn, with what is dated through it and nothing later. Such a day works out itself, and those before it that it changes: a receipt that goes back changes the average of the day on which it came, and with it what
 * left since. What a row is worth then and was not worth before is a new value row of that day.
 *
 * Quantities are counted in hundred-thousandths of the base unit, amounts in coins of the company's currency. Days are YYYY-MM-DD.
 */

/** A row of the stock ledger, but none of a transfer: those have no value. */
export interface Moved {
  id: string;
  day: string;
  /** Above zero came in, below zero went out. */
  quantity: bigint;
  /** The row that this one reverses. */
  reverses: string | null;
  /** Of what a customer brings back, the row with which it was delivered; of what goes back to a supplier, the row with which it came in. */
  returns: string | null;
  /** Of what left for a work order from which some came back, and of what came back: the order and the batch (rule 129 of docs/stages/04/design.md). Not of a reversal. */
  made_for?: string;
  /** Whether it is listed under *Costs missing* whenever it has no cost of its own, or only when there was nothing to take a cost from. */
  listed: 'always' | 'when_nothing_there';
}
/** What was written about such a row: its value rows of one day. `average` are those that this calculation wrote before. */
export interface Written {
  row: string;
  day: string;
  kind: 'price' | 'added' | 'average' | 'converted';
  quantity: bigint;
  amount: bigint;
}
/** An amount and the quantity it is for: an average that is not rounded. */
export interface Pool {
  quantity: bigint;
  amount: bigint;
}
export interface Known {
  /** In the order in which rule 77 shares: by day, and within one by the moment of posting, the document and the line. Those before `first` are here only because something that came back later names them. */
  rows: Moved[];
  written: Written[];
  /** The first day that is worked out. What was in stock when it began, and the average of the last day before it on which there was any. */
  first: string;
  opening: Pool;
  last_known: Pool | null;
  /** From this day on everything counts again: rows of the average that are dated earlier are right. */
  from: string;
  /** The first day that is not closed for accounts. What is dated before it and was posted later counts from here (rule 73). */
  open: string;
}
/** A conversion of rules 361 to 371 of docs/stages/07/design.md, not a reversal. `out` in the order of posting, `in` in line order with what each line counts for. */
export interface Conversion {
  day: string;
  /** The rows of all its lines in line order, and those that go out and come in among them. */
  lines: string[];
  out: string[];
  in: { row: string; weight: bigint }[];
}
/** One item of a day, or the items of a ring with its conversions. */
export interface Unit {
  days: Day[];
  ring: Conv[];
  /** Of a ring that was valued: whether nothing is left of its items, so that no average is right for them (rule 365, *An empty ring*). */
  empty?: boolean;
}
/** Rule 365 of docs/stages/07/design.md, for whoever values items that conversions join: `JOINING` of ring-days.ts. What reads one item at a time does without, and its script stays small. */
export interface Joining {
  /** The items of a day in the order in which they are valued. */
  planOf(days: Day[], conversions: Conv[], on: string): Unit[];
  /** Values the items of a ring at once. Answers the rows whose value changed. */
  workOutRing(unit: Unit, on: string, all: Map<string, Row>): Row[];
}
export interface Valued {
  /** The rows to be added, all of the kind *average*. */
  added: (Omit<Written, 'kind'> & { kind?: 'converted' })[];
  /** After the last day on which something moved. */
  closing: Pool;
  last_known: Pool | null;
  /** What came in from `first` on and is listed under *Costs missing*, in order: the ledger row, how much of it has no cost, and at how much that came in. */
  missing: { row: string; day: string; quantity: bigint; amount: bigint }[];
  missing_since: string | null;
}

export interface Conv {
  day: string;
  reversed: string | null;
  lines: Row[];
  out: Row[];
  in: { row: Row; weight: bigint }[];
  /** What each line that comes in is worth, in their order. Null when it has to be worked out. */
  shares: bigint[] | null;
}
export interface Row extends Moved {
  item: string;
  into: Day | null;
  conv: Conv | null;
  /** What a conversion brought it in at, what is written of that, and at what it stays when the conversion is reversed and there is nothing to take an average from. */
  converted: Pool;
  conv_there: Pool;
  frozen: bigint;
  /** What the rows of these kinds have added up to by now, and how often the average was worked out. */
  price: Pool;
  added: bigint;
  average: Pool;
  /** What the rows of the average say that are written. */
  there: Pool;
  /** The day from which its reversal counts. */
  reversed: string | null;
  /** What brings back what this row took out, and what sends back or reverses what it brought in, in order. */
  back: Row[];
  /** How much of what it brought in went back, and at what that came in. */
  gone: Pool;
  /** In a ring, what of that went back on the day it came: it is worth something else than what goes back later. */
  gone_at_once: Pool | null;
  /** What moved for the same work order, in order. */
  order: Row[] | null;
  /** How much of what came in is listed under *Costs missing*, and at how much it came in. */
  missing: Pool;
}
export interface Day {
  item: string;
  day: string;
  /** What a conversion brings in on it is worth something else. */
  fed: boolean;
  rows: Row[];
  opening: Pool;
  known: Pool | null;
  closing: Pool;
  /** What there was of it in the course of the day, but nothing that went back: the average is that of this. */
  whole: Pool;
}

export const none = (): Pool => ({ quantity: 0n, amount: 0n });
export const same = (a: Pool | null, b: Pool | null) => a?.quantity === b?.quantity && a?.amount === b?.amount;
export const add = (to: Pool, { quantity, amount }: Pool, times = 1n) => {
  to.quantity += times * quantity;
  to.amount += times * amount;
};
export const size = (value: bigint) => (value < 0n ? -value : value);
const part = (quantity: bigint, of: Pool) => divided(quantity * of.amount, of.quantity);

type Own = Pick<Known, 'rows' | 'written' | 'opening' | 'last_known'>;
export const valueDays = ({ first, from, open, ...own }: Known): Valued => valueTogether({ items: new Map([['', own]]), conversions: [], first, from, open }).get('')!;

/** Several items whose conversions join them, by item. `first` and `from` are those of all of them. */
export const valueTogether = (
  { items, conversions, first, from, open }: Pick<Known, 'first' | 'from' | 'open'> & { items: Map<string, Own>; conversions: Conversion[] }, joining?: Joining,
): Map<string, Valued> => {
  const rows = new Map<string, Row>();
  for (const [item, own] of items)
    for (const row of own.rows)
      rows.set(row.id, { ...row, item, into: null, conv: null, converted: none(), conv_there: none(), frozen: 0n, price: none(), added: 0n, average: none(), there: none(), reversed: null, back: [], gone: none(), gone_at_once: null, order: null, missing: none() });
  const orders = grouped([...rows.values()].filter(({ made_for }) => made_for), (row) => `${row.item} ${row.made_for!}`);
  for (const order of orders.values()) for (const row of order) row.order = order;
  const convs = new Map<string, Conv[]>();
  for (const some of conversions) {
    const conv: Conv = { day: some.day, reversed: null, lines: some.lines.map((id) => rows.get(id)!), out: some.out.map((id) => rows.get(id)!), in: some.in.map(({ row, weight }) => ({ row: rows.get(row)!, weight })), shares: null };
    for (const row of conv.lines) row.conv = conv;
    if (!convs.has(conv.day)) convs.set(conv.day, []);
    convs.get(conv.day)!.push(conv);
  }
  const later = (day: string) => (day < open ? open : day);
  /** The days on which something is dated, each with the days of items that it changes. */
  const dated = new Map<string, Set<string>>();
  const changes = (on: string, item: string, day: string) => {
    if (!dated.has(on)) dated.set(on, new Set());
    dated.get(on)!.add(`${item} ${day}`);
  };
  const daysOf = new Map<string, Day[]>([...items.keys()].map((item) => [item, []]));
  for (const row of rows.values()) {
    const days = daysOf.get(row.item)!;
    if (row.reverses) {
      const taken = rows.get(row.reverses);
      if (taken) {
        taken.reversed = row.day;
        if (taken.conv) taken.conv.reversed = row.day;
      }
    }
    rows.get(row.returns ?? row.reverses ?? '')?.back.push(row);
    if (row.day < first) continue;
    if (days.at(-1)?.day !== row.day) days.push({ item: row.item, day: row.day, fed: false, rows: [], opening: none(), known: null, closing: none(), whole: none() });
    row.into = days.at(-1)!;
    row.into.rows.push(row);
    if (row.day < from) continue;
    changes(later(row.day), row.item, row.day);
    // What it undoes counts in another way on its own day: goods that go back, or a return that is taken back. And so does the receipt whose return is taken back.
    const undone = row.quantity < 0n ? rows.get(row.returns ?? row.reverses ?? '') : rows.get(rows.get(row.reverses ?? '')?.returns ?? '');
    if (undone && undone.quantity > 0n) changes(later(row.day), row.item, undone.day);
    // What had left for a work order, and is reversed, counts for nothing in what came back from it.
    for (const back of cameBackSince(rows.get(row.reverses ?? ''))) changes(later(row.day), row.item, back.day);
  }

  /** What is written, by the day from which it counts. */
  const writtenOn = new Map<string, Written[]>();
  for (const [item, { written }] of items)
    for (const some of written) {
      const row = rows.get(some.row)!;
      if (some.day < later(from)) {
        take(row, some);
        if (row.reversed && some.day < row.reversed && (some.kind === 'converted' || some.kind === 'average')) row.frozen += some.amount;
        continue;
      }
      if (!writtenOn.has(some.day)) writtenOn.set(some.day, []);
      writtenOn.get(some.day)!.push(some);
      changes(some.day, item, (some.kind === 'average' || some.kind === 'converted') && !row.conv ? some.day : row.day);
    }
  const reversedOn = grouped([...rows.values()].filter((row) => row.conv && row.quantity > 0n && row.reversed && row.reversed >= from), (row) => later(row.reversed!));
  // Of what came in before the first day all of this went back: average.ts begins earlier where some of it stayed without a cost.
  for (const row of rows.values()) Object.assign(row, { average: { ...row.there }, converted: { ...row.conv_there }, gone: { ...row.there } });

  // On the first of them all days are worked out: what nothing new changes comes out as it was, and says what is listed under *Costs missing*.
  const begin = [...dated.keys()].sort()[0] ?? later(from);
  const every = [...daysOf.values()].flat();
  for (const { item, day } of every) if (day <= begin) changes(begin, item, day);
  const calendar = [...grouped(every, ({ day }) => day)].sort(([a], [b]) => (a < b ? -1 : 1));
  const plans = new Map<string, Unit[]>();

  const added = new Map<string, Valued['added']>([...items.keys()].map((item) => [item, []]));
  for (const on of [...dated.keys()].sort()) {
    const touched = new Set<Row>();
    for (const some of writtenOn.get(on) ?? []) {
      const row = rows.get(some.row)!;
      take(row, some);
      touched.add(row);
    }
    for (const row of reversedOn.get(on) ?? []) {
      row.frozen = row.converted.amount + row.average.amount;
      plans.delete(row.conv!.day);
    }
    const news = dated.get(on)!;
    // The rows whose value is another one than the day before, so that what comes back later is too.
    const moved = new Set<string>();
    const note = (some: Row[], ring: Conv[]) => {
      const its = new Set(ring);
      for (const row of some) {
        moved.add(row.id).add(goesBackTo(row) ?? row.id).add(row.made_for ?? row.id);
        if (!row.conv || row.quantity > 0n) continue;
        if (!its.has(row.conv)) row.conv.shares = null;
        for (const { row: to } of row.conv.in) if (to.into) to.into.fed = true;
      }
    };
    const before = new Map([...items].map(([item, { opening, last_known }]): [string, { closing: Pool; known: Pool | null }] => [item, { closing: opening, known: last_known }]));
    for (const [date, some] of calendar) {
      if (date > on) break;
      const own = convs.get(date);
      if (own && !plans.has(date)) {
        plans.set(date, joining!.planOf(some, own, on));
        // What a ring gave them is kept no longer than the ring: an empty one gave nothing.
        for (const conv of own) conv.shares = null;
        // An item that is in no ring any more shares by rule 77 again, also when its average stays.
        for (const day of some) day.fed = true;
      }
      for (const unit of own ? plans.get(date)! : some.map((day) => ({ days: [day], ring: [] as Conv[] }))) {
        const is_due = (day: Day) => {
          const before_it = before.get(day.item)!;
          return day.fed || news.has(`${day.item} ${day.day}`) || !same(day.opening, before_it.closing) || !same(day.known, before_it.known) || (moved.size > 0 && day.rows.some((row) => moved.has(goesBackTo(row) ?? '') || moved.has(cameWith(row) ?? '') || moved.has(cameBack(row) ? row.made_for! : '')));
        };
        if (unit.days.some(is_due)) {
          for (const day of unit.days) {
            Object.assign(day, { opening: before.get(day.item)!.closing, known: before.get(day.item)!.known, fed: false });
            for (const row of day.rows) touched.add(row);
          }
          note(unit.ring.length ? joining!.workOutRing(unit, on, rows) : workOut(unit.days[0], on, rows), unit.ring);
          for (const day of unit.days) day.fed = false;
        }
        for (const day of unit.days) before.set(day.item, { closing: day.closing, known: day.whole.quantity > 0n ? day.whole : day.known });
      }
    }
    for (const row of touched) {
      const [quantity, amount] = [row.average.quantity - row.there.quantity, row.average.amount - row.there.amount];
      if (quantity !== 0n || amount !== 0n) added.get(row.item)!.push({ row: row.id, day: on, quantity, amount });
      row.there = { ...row.average };
      const conv = { quantity: row.converted.quantity - row.conv_there.quantity, amount: row.converted.amount - row.conv_there.amount };
      if (conv.quantity !== 0n || conv.amount !== 0n) added.get(row.item)!.push({ row: row.id, day: on, ...conv, kind: 'converted' });
      row.conv_there = { ...row.converted };
    }
  }
  return new Map([...items].map(([item, { opening, last_known }]) => {
    const days = daysOf.get(item)!;
    const last = days.at(-1);
    const missing = days.flatMap((day) => day.rows.filter((row) => row.missing.quantity > 0n).map((row) => ({ row: row.id, day: day.day, ...row.missing })));
    return [item, {
      added: added.get(item)!, closing: last?.closing ?? opening, last_known: last ? (last.whole.quantity > 0n ? last.whole : last.known) : last_known,
      missing, missing_since: missing[0]?.day ?? null,
    }];
  }));
};

const take = (row: Row, { kind, quantity, amount }: Written) => {
  if (kind === 'average') add(row.there, { quantity, amount });
  else if (kind === 'converted') add(row.conv_there, { quantity, amount });
  else if (kind === 'price') add(row.price, { quantity, amount });
  else row.added += amount;
};
/** The row with which these goods had left, or nothing. */
const goesBackTo = (row: Row) => (row.quantity > 0n ? (row.returns ?? row.reverses) : null);
/** Of what goes back, the row with which it had come in, or nothing. */
const cameWith = (row: Row) => (row.quantity < 0n ? (row.returns ?? row.reverses) : null);

/** Whether it brings material back from a work order. */
const cameBack = (row: Row) => row.order !== null && row.quantity > 0n;
/** What came back from the work order for which this had left, on that day or later. */
const cameBackSince = (left: Row | undefined) => (left?.order && left.quantity < 0n ? left.order.filter((row) => cameBack(row) && row.day >= left.day) : []);

export const inForceOn = (conv: Conv, on: string) => conv.day <= on && !(conv.reversed && conv.reversed <= on);
/** What each line of a conversion that comes in is worth. */
const sharesOf = (conv: Conv) => (conv.shares ??= shared(sum(conv.out.map(({ average }) => -average.amount)), conv.in.map(({ weight }) => weight)));

/** Works out one day with everything that is dated through `on`. Answers the rows whose value changed. */
const workOut = (day: Day, on: string, all: Map<string, Row>) => {
  const own = comesIn(day, on, all);
  return goesOut(day, on, own, usuallyBack(day, on, all, own.whole));
};
/** What goes back at what it came in at (rule 77), but nothing where goods would stay without a value, or a value without goods: then it leaves like everything else. */
export const usuallyBack = (day: Day, on: string, all: Map<string, Row>, whole: Pool) => {
  const back = goingBack(day, on, all);
  const rest = less(whole, back);
  return (rest.quantity > 0n ? rest.amount > 0n : !rest.quantity && !rest.amount) ? back : new Map<Row, bigint>();
};
/** What is left without these rows, which leave at these amounts. */
export const less = (from: Pool, rows: Map<Row, bigint>): Pool => ({ quantity: from.quantity + sum([...rows.keys()].map(({ quantity }) => quantity)), amount: from.amount - sum([...rows.values()]) });
/** Whether a row counts on that day. */
const holdsOn = (on: string) => (row: Row) => row.day <= on && !(row.reversed && row.reversed <= on);

/** A part of what a row brought in. `at_once`: it goes back to the supplier on the day it came, and the rest of the row does not. */
export interface Part { row: Row; quantity: bigint; at_once?: boolean }
/** Notes at what a part that goes back came in. */
export const cameAt = ({ row, at_once }: Part, some: Pool) => {
  if (at_once) row.gone_at_once = some;
  else add(row.gone, some);
};
/**
 * What comes in on the day, by the two steps of rule 78, but what the conversions of a ring bring. In a ring three things wait for its average, because each has to cancel with a line that leaves the same day: `late`
 * has what came back on the day it left, what was reversed or returned on the day it came, and what a conversion brought that was reversed on its own day.
 */
export const comesIn = (day: Day, on: string, all: Map<string, Row>, ring?: Set<Conv>) => {
  const holds = holdsOn(on);
  const own = { ...day.opening }; // rule 78, first step: without anything that comes in at the average, and without what was added to a line that keeps goods without a cost
  const whole = { ...day.opening };
  const [kept, undone, late, undoneLater] = [[], [], [], []] as [Part[], Part[], Part[], Part[]];
  const worth = new Map<Row, Pool>();
  const cancels = (row: Row, quantity: bigint) => (ring ? late : undone).push({ row, quantity });
  const gone = new Map(day.rows.map((row) => [row, [row.gone, row.gone_at_once]]));
  for (const row of day.rows) {
    worth.set(row, none());
    Object.assign(row, { gone: none(), gone_at_once: null });
    if (row.quantity < 0n) continue;
    if (row.conv) {
      if (ring?.has(row.conv)) continue;
      row.converted = inForceOn(row.conv, on) ? { quantity: row.quantity, amount: sharesOf(row.conv)[row.conv.in.findIndex((line) => line.row === row)] } : none();
    }
    for (const pool of [own, whole]) {
      add(pool, row.price);
      add(pool, row.converted);
      pool.amount += row.added;
    }
    const left = all.get(goesBackTo(row) ?? '');
    const open = row.quantity - row.price.quantity - row.converted.quantity;
    if (row.reversed && row.reversed <= on) {
      if (row.reversed === row.day || left?.day === row.day) cancels(row, open);
      else if (row.conv) undoneLater.push({ row, quantity: open });
      else if (cameBack(row)) {
        // On one line and rounded once, but in a ring.
        const at_once = ring ? backFromOrder(row, (other) => other === row || holds(other)).at_once : 0n;
        if (at_once) late.push({ row, quantity: at_once });
        undone.push({ row, quantity: open - at_once });
      } else undone.push({ row, quantity: open });
    } else if (left && left.day === row.day) cancels(row, open);
    else if (cameBack(row)) {
      const { earlier: back, at_once } = backFromOrder(row, holds);
      worth.set(row, back);
      add(own, back);
      add(whole, back);
      if (ring) late.push({ row, quantity: at_once });
      undone.push({ row, quantity: open - back.quantity - (ring ? at_once : 0n) });
    } else if (left) {
      const back = { quantity: open, amount: backAt(left, row, holds) };
      worth.set(row, back);
      add(own, back);
      add(whole, back);
    } else {
      const sent = (some: Row[]) => sum(some.map(({ quantity }) => -quantity));
      const back = row.back.filter(holds);
      const gone = least(sent(back), open); // both are never above what is open, but while a posting is only half to be seen
      const at_once = ring ? least(sent(back.filter((other) => other.day === row.day)), gone) : 0n;
      kept.push({ row, quantity: open - gone });
      if (open > gone) own.amount -= row.added;
      if (at_once) late.push({ row, quantity: at_once, at_once: true });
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
  for (const { row } of [...undone, ...late, ...undoneLater]) row.missing = none();
  kept.forEach(({ row, quantity }, i) => {
    row.missing = row.listed === 'always' || !amounts_in ? { quantity, amount: amounts_in?.[i] ?? 0n } : none();
  });
  // Rule 370 of docs/stages/07/design.md: what a conversion brought that was reversed later stays at what it was worth on the day before that, when nothing else was there on its day. Then it has a cost of its own.
  if (whole.quantity > 0n) undone.push(...undoneLater);
  else
    for (const { row, quantity } of undoneLater) {
      comeInAt({ row, quantity }, row.frozen);
      row.gone = { quantity, amount: row.frozen };
    }
  const amounts_undone = comeIn(undone, { ...whole });
  undone.forEach(({ row, quantity }, i) => add(row.gone, { quantity, amount: amounts_undone?.[i] ?? 0n }));
  return { whole, worth, late, gone };
};

/** Rule 77, *What goes back*: the rows that take back what came in, and at what. `earlier`: only what came on an earlier day. */
export const goingBack = (day: Day, on: string, all: Map<string, Row>, earlier = false) => {
  const holds = holdsOn(on);
  return new Map(day.rows.flatMap((row) => {
    const amount = earlier && all.get(cameWith(row) ?? '')?.day === day.day ? null : goesBackAt(row, all, holds);
    return amount === null ? [] : [[row, amount] as const];
  }));
};

/** What leaves: `back` at what it came in at, and `fixed`, the lines into conversions of a ring, at what they take. The others share the rest. */
export const goesOut = (day: Day, on: string, { whole, worth, gone }: Pick<ReturnType<typeof comesIn>, 'whole' | 'worth' | 'gone'>, back: Map<Row, bigint>, fixed = new Map<Row, bigint>()) => {
  const rest = less(whole, back);
  day.whole = rest.quantity > 0n ? { ...rest } : whole;
  const others = day.rows.filter((row) => row.quantity < 0n && !back.has(row) && !fixed.has(row));
  const shares = less(rest, fixed);
  const amounts = shares.quantity > 0n ? shareOut(shares, others.map(({ quantity }) => -quantity)) : others.map(() => 0n);
  const out = new Map([...back, ...fixed, ...others.map((row, i) => [row, amounts[i]] as const)]);
  for (const [row, amount] of out) worth.set(row, { quantity: row.quantity, amount: -amount });
  day.closing = less(whole, out);

  // A return that is reversed leaves its share to the others, even where another one of the same quantity takes its place on that day and what is gone is the same.
  const changed = [...worth].filter(([row, value]) => !same(row.average, value) || gone.get(row)!.some((was, i) => !same(was, [row.gone, row.gone_at_once][i])) || row.reversed === on || row.back.some((back) => back.reversed === on)).map(([row]) => row);
  for (const [row, value] of worth) row.average = value;
  return changed;
};

/** Rule 77: what leaves shares the value with what stays, so the last piece takes all that is left. */
const shareOut = ({ quantity, amount }: Pool, out: bigint[]) => {
  const stays = quantity - sum(out);
  return shared(amount, stays > 0n ? [...out, stays] : out).slice(0, out.length);
};

/**
 * Rule 77, *What goes back*: what these goods came in at, or null for what does not go back. A return that is reversed does not either. All that went back of one row is one amount, which its returns share
 * (*Sharing an amount*).
 */
const goesBackAt = (row: Row, all: Map<string, Row>, holds: (row: Row) => boolean) => {
  const came = all.get(cameWith(row) ?? '');
  if (!came || came.quantity < 0n || came.day > row.day || !holds(row)) return null;
  const at_once = came.gone_at_once !== null && row.day === came.day;
  const back = came.back.filter((other) => holds(other) && (!came.gone_at_once || (other.day === came.day) === at_once));
  return shared((at_once ? came.gone_at_once! : came.gone).amount, back.map(({ quantity }) => -quantity))[back.indexOf(row)];
};

/** Rule 79: goods that had left on an earlier day come back at what they left at, less what came back on the day they left. */
const backAt = (left: Row, row: Row, holds: (row: Row) => boolean) => {
  const back = left.back.filter(holds);
  const [at_once, later] = [back.filter(({ day }) => day === left.day), back.filter(({ day }) => day !== left.day)];
  const amount = size(left.average.amount) - sum(at_once.map(({ average }) => average.amount));
  const still = size(left.quantity) - sum(at_once.map(({ quantity }) => quantity));
  const stays = still - sum(later.map(({ quantity }) => quantity));
  const parts = shared(amount > 0n ? amount : 0n, [...later.map(({ quantity }) => quantity), stays > 0n ? stays : 0n]);
  return parts[later.indexOf(row)] ?? 0n;
};

/**
 * Rule 129 of docs/stages/04/design.md: how much of this return had left for its work order on earlier days, and at what that comes back. What left on the day of a return comes back first, and at the average of
 * that day; so does what is more than had left by then, because the return is dated before it or because it was reversed since.
 *
 * All that left on earlier days is one amount for one quantity, whatever the document, less all that came back since, at whatever it did. Each return takes its share of what is still out (*Sharing an amount*). Where
 * more came back than had left, both are below zero until more has left. `at_once` is how much of it left on the day it came back.
 */
const backFromOrder = (row: Row, holds: (row: Row) => boolean): { earlier: Pool; at_once: bigint } => {
  const out = none();
  for (const some of grouped(row.order!.filter((other) => other.day <= row.day && holds(other)), ({ day }) => day).values()) {
    const still = { ...out };
    let today = -sum(some.filter((other) => !cameBack(other)).map(({ quantity }) => quantity));
    for (const back of some.filter(cameBack)) {
      const at_once = least(back.quantity, today);
      const quantity = least(back.quantity - at_once, most(still.quantity, 0n));
      const earlier = { quantity, amount: quantity ? part(quantity, { ...still, amount: most(still.amount, 0n) }) : 0n };
      if (back === row) return { earlier, at_once };
      today -= at_once;
      add(still, earlier, -1n);
    }
    for (const other of some) add(out, { quantity: other.quantity, amount: other.average.amount }, -1n);
  }
  return { earlier: none(), at_once: 0n };
};
export const least = (a: bigint, b: bigint) => (a < b ? a : b);
const most = (a: bigint, b: bigint) => (a > b ? a : b);
