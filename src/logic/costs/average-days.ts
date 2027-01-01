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
  /** Of what left for a work order from which some came back or that takes items round in a circle, and of what came back: the order and the batch (rule 129 of docs/stages/04/design.md). Not of a reversal. */
  made_for?: string;
  /** Whether it left for a work order. */
  for_order?: boolean;
  /** Where one row stands for several lines that left one after the other: how much on each. Together they are `quantity`, and each has its share of an amount by itself. */
  each?: bigint[];
  /** Whether it is listed under *Costs missing* whenever it has no cost of its own, or only when there was nothing to take a cost from. What a work order made never is. */
  listed: 'always' | 'when_nothing_there' | 'never';
}
/** What was written about such a row: its value rows of one day. `average` and `taken_off` are those that this calculation wrote before. `material` and `work` are the price of what a work order made. */
export interface Written {
  row: string;
  day: string;
  kind: 'price' | 'added' | 'average' | 'material' | 'work' | 'outside' | 'taken_off';
  quantity: bigint;
  amount: bigint;
}
/** An amount and the quantity it is for: an average that is not rounded. */
export interface Pool {
  quantity: bigint;
  amount: bigint;
  /** Rule 78: it is worked out from nothing but goods that undo a movement and came in at zero because nothing told a cost. So it tells none either. */
  tells_none?: boolean;
}
export interface Known {
  /** In the order in which rule 77 shares: by day, and within one by the moment of posting, the document and the line. Those before `first` are here only because something that came back later names them. */
  rows: Moved[];
  written: Written[];
  /** The first day that is worked out. What was in stock when it began, and the average of the last day before it on which there was any. */
  first: string;
  /** The last one, when average.ts goes on with the next in a call of its own. Rows after it are here only because they take back or bring back something. */
  last?: string;
  /** Then also what the call before worked out for its goods that went back: how much of each row, and at what that had come in. */
  gone?: Map<string, Pool>;
  opening: Pool;
  last_known: Pool | null;
  /** From this day on everything counts again: rows of the average that are dated earlier are right. */
  from: string;
  /** The first day that is not closed for accounts. What is dated before it and was posted later counts from here (rule 73). */
  open: string;
  circles?: Circles;
}
/** Rule 133 of docs/stages/04/design.md: the work orders that take the item round in a circle. circles.ts finds them. */
export interface Circles extends OfCircles {
  /** Those of a day, with everything that is dated through `on`. */
  of(day: string, on: string): Set<string>;
  /** When they can be others than before: from `on` on, for that `day`. */
  changes: { on: string; day: string }[];
}
/** What of it circle-days.ts works out. ⛔ It comes with the circles and is not imported here: the accounting export has this file too, and never needs it. */
export interface OfCircles {
  used(day: Day, orders: Set<string>, holds: (row: Row) => boolean): Used[] | null;
  /** Brings the lines into what each row is worth and into what there was on the day. `back`: values what was undone on its own day. */
  close(circle: Used[], whole: Pool, worth: Map<Row, Pool>, back: () => void): void;
}
/** What a row undid of a line on the same day, and for what amount. */
export interface Undone {
  row: Row;
  quantity: bigint;
  amount: bigint;
}
/** A line with which such an order used the item: how much of it was not undone on that day, for what amount, how much of that goes out at nothing, and what undid the rest. */
export interface Used {
  row: Row;
  used: bigint;
  amount: bigint;
  free: bigint;
  undone_by: Undone[];
}
export interface Valued {
  /** The rows to be added. */
  added: (Omit<Written, 'kind'> & { kind: 'average' | 'taken_off' })[];
  /** After the last day on which something moved. */
  closing: Pool;
  last_known: Pool | null;
  /** What came in from `first` on and is listed under *Costs missing*, in order: the ledger row, how much of it has no cost, and at how much that came in. */
  missing: { row: string; day: string; quantity: bigint; amount: bigint }[];
  missing_since: string | null;
  /** From `first` on: what work orders in a circle used beyond what there was at the end of the day before, which goes out at nothing, and what was taken off because they took the last. */
  circled: { row: string; free: bigint; off: bigint }[];
  /** `gone` for the next call. */
  gone: Map<string, Pool>;
}

export interface Row extends Moved {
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
  /** What moved for the same work order, in order. */
  order: Row[] | null;
  /** How much of what came in is listed under *Costs missing*, and at how much it came in. */
  missing: Pool;
  /** What a circle left of the value of an item without goods, and what is written of that; and how much of the row went out at nothing. Below zero, as what leaves is. */
  off: bigint;
  off_there: bigint;
  free: bigint;
}
export interface Day {
  day: string;
  rows: Row[];
  opening: Pool;
  known: Pool | null;
  closing: Pool;
  /** What there was of it in the course of the day, but nothing that went back: the average is that of this. */
  whole: Pool;
}

const none = (): Pool => ({ quantity: 0n, amount: 0n });
const same = (a: Pool | null, b: Pool | null) => a?.quantity === b?.quantity && a?.amount === b?.amount && !a?.tells_none === !b?.tells_none;
export const add = (to: Pool, { quantity, amount }: Pool, times = 1n) => {
  to.quantity += times * quantity;
  to.amount += times * amount;
};
const size = (value: bigint) => (value < 0n ? -value : value);
export const part = (quantity: bigint, of: Pool) => divided(quantity * of.amount, of.quantity);

/** The day on which something counts that is dated on a day: never one before the first open day (rule 73). */
export const notBefore = (open: string) => (day: string) => (day < open ? open : day);
export const valueDays = ({ rows: moved, written, first, last: end, gone: gone_before, opening, last_known, from, open, circles }: Known): Valued => {
  const rows = new Map<string, Row>(moved.map((row) => [row.id, { ...row, price: none(), added: 0n, average: none(), there: none(), reversed: null, back: [], gone: none(), order: null, missing: none(), off: 0n, off_there: 0n, free: 0n }]));
  const orders = grouped([...rows.values()].filter(({ made_for }) => made_for), (row) => row.made_for!);
  for (const order of orders.values()) for (const row of order) row.order = order;
  const days: Day[] = [];
  const outside = ({ day }: Row) => day < first || (end !== undefined && day > end);
  const later = notBefore(open);
  /** The days on which something is dated, each with the days that it changes. */
  const dated = new Map<string, Set<string>>();
  const changes = (on: string, day: string) => {
    if (!dated.has(on)) dated.set(on, new Set());
    dated.get(on)!.add(day);
  };
  for (const row of rows.values()) {
    if (row.reverses) {
      const taken = rows.get(row.reverses);
      if (taken) taken.reversed = row.day;
    }
    rows.get(row.returns ?? row.reverses ?? '')?.back.push(row);
    if (outside(row)) continue;
    if (days.at(-1)?.day !== row.day) days.push({ day: row.day, rows: [], opening: none(), known: null, closing: none(), whole: none() });
    days.at(-1)!.rows.push(row);
    if (row.day < from) continue;
    changes(later(row.day), row.day);
    // What it undoes counts in another way on its own day: goods that go back, or a return that is taken back. And so does the receipt whose return is taken back.
    const undone = row.quantity < 0n ? rows.get(row.returns ?? row.reverses ?? '') : rows.get(rows.get(row.reverses ?? '')?.returns ?? '');
    if (undone && undone.quantity > 0n) changes(later(row.day), undone.day);
    // What had left for a work order, and is reversed, counts for nothing in what came back from it.
    for (const back of cameBackSince(rows.get(row.reverses ?? ''))) changes(later(row.day), back.day);
  }

  /** What is written, by the day from which it counts. */
  const writtenOn = new Map<string, Written[]>();
  for (const some of written) {
    const row = rows.get(some.row)!;
    if (some.day < later(from) || outside(row)) {
      take(row, some);
      continue;
    }
    if (!writtenOn.has(some.day)) writtenOn.set(some.day, []);
    writtenOn.get(some.day)!.push(some);
    if (some.kind === 'average' || some.kind === 'taken_off') changes(some.day, some.day);
    else changes(some.day, row.day);
  }
  for (const { on, day } of circles?.changes ?? []) if (day >= first && on >= from) changes(later(on), day);
  // Of what came in before the first day all of this went back: average.ts begins earlier where some of it stayed without a cost.
  for (const row of rows.values()) Object.assign(row, { average: { ...row.there }, gone: { ...((outside(row) && gone_before?.get(row.id)) || row.there) }, off: row.off_there });

  // On the first of them all days are worked out: what nothing new changes comes out as it was, and says what is listed under *Costs missing*.
  const begin = [...dated.keys()].sort()[0] ?? later(from);
  for (const { day } of days) if (day <= begin) changes(begin, day);

  const added: Valued['added'] = [];
  for (const on of [...dated.keys()].sort()) {
    const touched = new Set<Row>();
    for (const some of writtenOn.get(on) ?? []) {
      const row = rows.get(some.row)!;
      take(row, some);
      touched.add(row);
    }
    // The rows whose value is another one than the day before, so that what comes back later is too.
    const moved = new Set<string>();
    let before_it: { closing: Pool; known: Pool | null } = { closing: opening, known: last_known };
    for (const day of days) {
      if (day.day > on) break;
      if (dated.get(on)!.has(day.day) || !same(day.opening, before_it.closing) || !same(day.known, before_it.known) || day.rows.some((row) => moved.has(goesBackTo(row) ?? '') || moved.has(cameWith(row) ?? '') || moved.has(cameBack(row) ? row.made_for! : ''))) {
        Object.assign(day, { opening: before_it.closing, known: before_it.known });
        for (const row of workOut(day, on, rows, circles)) moved.add(row.id).add(goesBackTo(row) ?? row.id).add(row.made_for ?? row.id);
        for (const row of day.rows) touched.add(row);
      }
      before_it = { closing: day.closing, known: day.whole.quantity > 0n ? day.whole : day.known };
    }
    for (const row of touched) {
      const [quantity, amount] = [row.average.quantity - row.there.quantity, row.average.amount - row.there.amount];
      if (quantity !== 0n || amount !== 0n) added.push({ row: row.id, day: on, kind: 'average', quantity, amount });
      if (row.off !== row.off_there) added.push({ row: row.id, day: on, kind: 'taken_off', quantity: 0n, amount: row.off - row.off_there });
      row.there = { ...row.average };
      row.off_there = row.off;
    }
  }
  const last = days.at(-1);
  const missing = days.flatMap((day) => day.rows.filter((row) => row.missing.quantity > 0n).map((row) => ({ row: row.id, day: day.day, ...row.missing })));
  return {
    added, closing: last?.closing ?? opening, last_known: last ? (last.whole.quantity > 0n ? last.whole : last.known) : last_known,
    missing, missing_since: missing[0]?.day ?? null,
    circled: days.flatMap((day) => day.rows.filter(({ free, off }) => free || off).map(({ id, free, off }) => ({ row: id, free, off }))),
    gone: new Map([...rows.values()].filter((row) => row.quantity > 0n && row.back.length).map((row) => [row.id, row.gone])),
  };
};

const take = (row: Row, { kind, quantity, amount }: Written) => {
  if (kind === 'average') add(row.there, { quantity, amount });
  else if (kind === 'taken_off') row.off_there += amount;
  else if (kind === 'added') row.added += amount;
  else add(row.price, { quantity, amount });
};
/** The row with which these goods had left, or nothing. */
const goesBackTo = (row: Row) => (row.quantity > 0n ? (row.returns ?? row.reverses) : null);
/** Of what goes back, the row with which it had come in, or nothing. */
const cameWith = (row: Row) => (row.quantity < 0n ? (row.returns ?? row.reverses) : null);

/** Whether it brings material back from a work order. */
export const cameBack = (row: Row) => row.order !== null && row.quantity > 0n;
/** What came back from the work order for which this had left, on that day or later. */
const cameBackSince = (left: Row | undefined) => (left?.order && left.quantity < 0n ? left.order.filter((row) => cameBack(row) && row.day >= left.day) : []);

/** Works out one day with everything that is dated through `on`. Answers the rows whose value changed. */
const workOut = (day: Day, on: string, all: Map<string, Row>, circles?: Circles) => {
  const holds = (row: Row) => row.day <= on && !(row.reversed && row.reversed <= on);
  const orders = circles?.of(day.day, on);
  const circle = orders?.size ? circles!.used(day, orders, holds) : null;
  const start = circle ? { quantity: day.opening.quantity - sum(circle.map(({ used }) => used)), amount: day.opening.amount - sum(circle.map(({ amount }) => amount)) } : { quantity: day.opening.quantity, amount: day.opening.amount };
  const { known } = day;
  const own = { ...start }; // rule 78, first step: without anything that comes in at the average, and without what was added to a line that keeps goods without a cost
  const whole = { ...start };
  const kept: { row: Row; quantity: bigint }[] = [];
  const undone: { row: Row; quantity: bigint }[] = [];
  /** Of a circle: what of its own lines, and of what came in, was undone on its own day. Elsewhere it is worth the same as what is undone later. */
  const at_once: typeof undone = [];
  /** What left for a work order on this day and was undone on it, and on a day with a circle whatever else did: it leaves and comes in at one amount, the average of the day without either, and changes nothing. */
  const returned: { row: Row; lines: { row: Row; quantity: bigint }[]; beyond?: bigint }[] = [];
  const of_circle = new Set(circle?.map(({ row }) => row));
  const stays_out = new Map(day.rows.filter((row) => (circle ? row.quantity < 0n && !of_circle.has(row) : row.for_order)).map((row) => [row, row.reversed === row.day && row.day <= on ? 0n : -row.quantity]));
  /** How much of what a return brings back left on this day: of the line posted last first. */
  const undoes = (row: Row, quantity: bigint) => {
    const lines = [];
    let left = quantity;
    for (const [line, still] of [...stays_out].reverse()) {
      const some = line.made_for === row.made_for && holds(line) ? least(left, still) : 0n;
      if (!some) continue;
      lines.push({ row: line, quantity: some });
      stays_out.set(line, still - some);
      left -= some;
    }
    if (lines.length) returned.push({ row, lines, beyond: left });
    return left;
  };
  const undoneOn = (day_of: string | null, row: Row, quantity: bigint) => (circle && day_of === row.day ? at_once : undone).push({ row, quantity });
  /** Whether anything is there, or came in, that tells a cost, if only that it is nothing: all but what the second step of rule 78 brings in without one. */
  let tells = start.quantity > 0n && !day.opening.tells_none;
  const worth = new Map<Row, Pool>();
  const gone = new Map(day.rows.map((row) => [row, row.gone]));
  for (const row of day.rows) {
    worth.set(row, none());
    row.gone = none();
    if (row.quantity < 0n) continue;
    for (const pool of [own, whole]) {
      add(pool, row.price);
      pool.amount += row.added;
    }
    tells ||= row.price.quantity > 0n;
    const left = all.get(goesBackTo(row) ?? '');
    const open = row.quantity - row.price.quantity;
    if (row.reversed && row.reversed <= on) undoneOn(row.reversed, row, open);
    else if (left && stays_out.has(left)) {
      returned.push({ row, lines: [{ row: left, quantity: open }] });
      if (!row.reverses) stays_out.set(left, stays_out.get(left)! - open);
    }
    else if (left && left.day === row.day) undoneOn(row.day, row, open);
    else if (left || cameBack(row)) {
      const from_order = cameBack(row);
      const back = from_order ? backFromOrder(row, holds) : { quantity: open, amount: backAt(left!, row, holds) };
      worth.set(row, back);
      add(own, back);
      add(whole, back);
      tells ||= back.quantity > 0n;
      if (from_order) undoneOn(row.day, row, circle?.some((line) => line.row.made_for === row.made_for) ? open - back.quantity : undoes(row, open - back.quantity));
    } else {
      const sent_back = row.back.filter(holds);
      const sent = sum(sent_back.map(({ quantity }) => -quantity));
      const gone = sent > open ? open : sent; // both are never above what is open, but while a posting is only half to be seen
      kept.push({ row, quantity: open - gone });
      if (open > gone) own.amount -= row.added;
      const today = circle ? least(gone, sum(sent_back.filter(({ day }) => day === row.day).map(({ quantity }) => -quantity))) : 0n;
      if (today) at_once.push({ row, quantity: today });
      undone.push({ row, quantity: gone - today });
    }
  }
  /** Each by itself, at an average that none of them changes. */
  const comeIn = (some: typeof kept, average: Pool, known: Pool | null) => {
    const at = average.quantity > 0n ? average : known;
    const amounts = some.map(({ quantity }) => (at && quantity > 0n ? part(quantity, at) : 0n));
    some.forEach(({ row, quantity }, i) => {
      add(worth.get(row)!, { quantity, amount: amounts[i] });
      add(whole, { quantity, amount: amounts[i] });
    });
    return at ? amounts : null;
  };
  const amounts_in = comeIn(kept, own, known);
  /** Whether what they came in at, when that is nothing, is what goods cost. */
  const told = own.quantity > 0n ? tells : known !== null && !known.tells_none;
  tells ||= kept.some(({ quantity }) => quantity > 0n);
  for (const { row } of [...undone, ...at_once, ...returned]) row.missing = none();
  kept.forEach(({ row, quantity }, i) => {
    row.missing = row.listed === 'always' || !amounts_in || (row.listed === 'when_nothing_there' && !told && amounts_in[i] === 0n) ? { quantity, amount: amounts_in?.[i] ?? 0n } : none();
  });
  const before_undone = { ...whole };
  const comeBack = (some: typeof undone, average: Pool, known: Pool | null) => {
    const amounts = comeIn(some, average, known) ?? [];
    some.forEach(({ row, quantity }, i) => add(row.gone, { quantity, amount: amounts[i] ?? 0n }));
    return amounts;
  };
  comeBack(undone, before_undone, known);
  // Where nothing else was there, what they came in at was the last known cost.
  if (before_undone.quantity <= 0n && known && !known.tells_none) tells ||= undone.some(({ quantity }) => quantity > 0n);
  /** The same line by line: each part is rounded by itself, so that its line leaves at what comes back of it. */
  const by_row = new Map<Row, Undone[]>();
  for (const of of (circle ?? []).flatMap(({ undone_by }) => undone_by)) by_row.set(of.row, [...(by_row.get(of.row) ?? []), of]);
  const parts: { row: Row; quantity: bigint; of?: Undone }[] = at_once.flatMap(({ row, quantity }) => {
    // In the order in which it takes them, the line posted last first: what is beyond them comes after the one that it took last.
    const lines = (by_row.get(row) ?? []).map((of) => ({ row, quantity: of.quantity, of })).reverse();
    const rest = quantity - sum(lines.map((line) => line.quantity));
    return rest > 0n ? [...lines, { row, quantity: rest }] : lines;
  });
  for (const row of day.rows) Object.assign(row, { off: 0n, free: 0n });
  const out = day.rows.filter((row) => row.quantity < 0n && !of_circle.has(row));
  /** Of a circle: what else there was, without what was undone on the day. */
  let around: Pool | null = null;
  let at: Pool | null = null;
  if (circle) circles!.close(circle, whole, worth, () => {
    // At the average at which everything else leaves: what goes back that came in on an earlier day is taken off first.
    const { back, rest } = goBack(out.filter((row) => !at_once.some((undone) => undone.row.id === cameWith(row))), whole, all, holds);
    around = { ...rest };
    at = back.size ? rest : before_undone.quantity > 0n ? before_undone : { ...whole };
    const amounts = comeBack(parts, at, null);
    // What came back beyond what had left is rounded together with the part of the line before it, of which it changes the amount.
    parts.forEach(({ row, quantity, of }, i) => {
      if (of || !i || parts[i - 1].row !== row || at!.quantity <= 0n) return;
      const more = part(quantity + parts[i - 1].quantity, at!) - amounts[i] - amounts[i - 1];
      amounts[i - 1] += more;
      for (const pool of [worth.get(row)!, row.gone, whole]) pool.amount += more;
    });
    amounts.forEach((amount, i) => { if (parts[i].of) parts[i].of!.amount = amount; });
  });
  const { back, rest } = goBack(out, whole, all, holds);
  const others = out.filter((row) => !back.has(row));
  const amounts = shareOut(rest, others.map((row) => row.each ?? [stays_out.get(row) ?? -row.quantity]));
  for (const [row, at] of [...back, ...others.map((row, i) => [row, amounts[i]] as const)]) worth.set(row, { quantity: row.quantity, amount: -at });
  const in_all = { ...whole };
  // Where everything goes back that there is, the average is that of all of it (rule 77 of stage 3).
  at ??= rest.quantity > 0n ? rest : whole.quantity > 0n ? whole : known;
  const beyond_at = before_undone.quantity > 0n ? before_undone : known;
  for (const { row, lines, beyond = 0n } of returned) {
    // Each part is rounded by itself, so that its line leaves at what comes back of it.
    const parts = lines.map((line) => ({ quantity: line.quantity, amount: at && at.quantity > 0n ? part(line.quantity, at) : 0n }));
    // What came back beyond what had left is rounded together with the part taken last, each of the two at its own average.
    if (beyond && at && at.quantity > 0n && beyond_at && beyond_at.quantity > 0n)
      parts.at(-1)!.amount = divided(parts.at(-1)!.quantity * at.amount * beyond_at.quantity + beyond * beyond_at.amount * at.quantity, at.quantity * beyond_at.quantity) - part(beyond, beyond_at);
    for (const pool of [worth.get(row)!, row.gone, in_all]) for (const some of parts) add(pool, some);
    parts.forEach(({ amount }, i) => { worth.get(lines[i].row)!.amount -= amount; });
  }
  const average = around ?? rest;
  day.whole = { ...(average.quantity > 0n ? average : circle ? none() : whole), ...(!tells && { tells_none: true }) };
  day.closing = { quantity: in_all.quantity + sum(out.map((row) => row.quantity)), amount: in_all.amount + sum(out.map((row) => worth.get(row)!.amount)), ...(!tells && { tells_none: true }) };

  // A return that is reversed leaves its share to the others, even where another one of the same quantity takes its place on that day and what is gone is the same.
  const changed = [...worth].filter(([row, value]) => !same(row.average, value) || !same(row.gone, gone.get(row)!) || row.reversed === on || row.back.some((back) => back.reversed === on)).map(([row]) => row);
  for (const [row, value] of worth) row.average = value;
  return changed;
};

/** Rule 77: which of what leaves goes back, at what it came in at, and what is left beside it. */
const goBack = (out: Row[], whole: Pool, all: Map<string, Row>, holds: (row: Row) => boolean) => {
  const back = new Map(out.flatMap((row) => { const amount = goesBackAt(row, all, holds); return amount === null ? [] : [[row, amount] as const]; }));
  const [quantity, amount] = [sum([...back.keys()].map((row) => -row.quantity)), sum([...back.values()])];
  // Unless goods would stay without a value, or a value without goods: then what goes back leaves like everything else.
  if (quantity < whole.quantity ? whole.amount <= amount : quantity > whole.quantity || whole.amount !== amount) back.clear();
  const rest = back.size ? { quantity: whole.quantity - quantity, amount: whole.amount - amount } : whole;
  return { back, rest };
};

/** Rule 77: what leaves shares the value with what stays, so the last piece takes all that is left. Answers for each row what its lines have together. */
const shareOut = ({ quantity, amount }: Pool, out: bigint[][]) => {
  const lines = out.flat();
  const stays = quantity - sum(lines);
  const parts = quantity > 0n ? shared(amount, stays > 0n ? [...lines, stays] : lines) : [];
  let next = 0;
  return out.map((own) => sum(parts.slice(next, (next += own.length))));
};

/**
 * Rule 77, *What goes back*: what these goods came in at, or null for what does not go back. A return that is reversed does not either. All that went back of one row is one amount, which its returns share
 * (*Sharing an amount*).
 */
const goesBackAt = (row: Row, all: Map<string, Row>, holds: (row: Row) => boolean) => {
  const came = all.get(cameWith(row) ?? '');
  if (!came || came.quantity < 0n || came.day > row.day || !holds(row)) return null;
  const back = came.back.filter(holds);
  return shared(came.gone.amount, back.map(({ quantity }) => -quantity))[back.indexOf(row)];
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
 * more came back than had left, both are below zero until more has left.
 */
const backFromOrder = (row: Row, holds: (row: Row) => boolean): Pool => {
  const out = none();
  for (const some of grouped(row.order!.filter((other) => other.day <= row.day && holds(other)), ({ day }) => day).values()) {
    const still = { ...out };
    let today = -sum(some.filter((other) => !cameBack(other)).map(({ quantity }) => quantity));
    for (const back of some.filter(cameBack)) {
      const at_once = least(back.quantity, today);
      const quantity = least(back.quantity - at_once, most(still.quantity, 0n));
      const earlier = { quantity, amount: quantity ? part(quantity, { ...still, amount: most(still.amount, 0n) }) : 0n };
      if (back === row) return earlier;
      today -= at_once;
      add(still, earlier, -1n);
    }
    for (const other of some) add(out, { quantity: other.quantity, amount: other.average.amount }, -1n);
  }
  return none();
};
export const least = (a: bigint, b: bigint) => (a < b ? a : b);
export const most = (a: bigint, b: bigint) => (a > b ? a : b);
