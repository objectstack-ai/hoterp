import { divided, shared, sum } from '../amounts.js';
import { counts, type Making, type Turning } from './circles.js';

/**
 * What the goods are worth that a work order made: rules 129 to 131 of docs/stages/04/design.md, and rule 292 of docs/stages/05/design.md. It works with what orders.ts has read, and reads nothing itself.
 *
 * As the average of an item, it is worked out for every day from which something counts, with what is dated through that day and nothing later. The expected cost stands from the day of the report on. Finish settles it, on its
 * own day and on every later one on which the cost of the order changes.
 */
export const KINDS = ['material', 'work', 'outside'] as const;
export type Kind = (typeof KINDS)[number];

/** A value row of what the order made. `expected` on those that were written when the job first met the goods. */
export interface MadeValue {
  row: string;
  day: string;
  kind: Kind;
  expected: boolean;
  quantity: bigint;
  amount: bigint;
}
export interface Settling {
  order: Making;
  /** By the row of the stock ledger of what was used, what it was worth: what was taken off is not among it. */
  values: Map<string, { day: string; amount: bigint }[]>;
  /** What the reported minutes cost, by report. */
  work: { day: string; reversed: string | null; amount: bigint }[];
  /** What suppliers did for it, by the day from which it counts. */
  outside: { day: string; amount: bigint }[];
  written: MadeValue[];
  /** For the whole order, and for how many pieces that is. Null while it is not worked out. */
  expected: (Record<Kind, bigint> & { pieces: bigint }) | null;
  /** The first day that is not closed for accounts. */
  open: string;
  /** From which days on the order counts as one that used what it had made itself, and from which it does no more (rule 131). */
  turnings: Turning[];
}

const ALWAYS = '9999-12-31';
/** What the order cost, with everything that is dated through a day. */
export const costOn = ({ order, values, work, outside }: Pick<Settling, 'order' | 'values' | 'work' | 'outside'>, kind: Kind, on = ALWAYS) =>
  kind === 'outside' ? sum(outside.filter(({ day }) => day <= on).map(({ amount }) => amount))
  : kind === 'work' ? sum(work.filter((some) => counts(some, on)).map(({ amount }) => amount))
  : -sum(order.used.filter((some) => counts(some, on)).flatMap(({ row }) => (values.get(row) ?? []).filter(({ day }) => day <= on).map(({ amount }) => amount)));

/** Once the order is finished, the days on which something about it can change: the day of Finish and later ones. */
const changesOf = ({ order, values, work, outside, open, turnings }: Settling, rows: MadeValue[]) => {
  const later = (day: string) => (day < open ? open : day);
  const finished = order.finished_on && later(order.finished_on);
  if (!finished) return [];
  const changes = [
    finished, ...order.made.flatMap(({ day, reversed }) => [day, reversed]), ...work.flatMap(({ day, reversed }) => [day, reversed]),
    ...order.used.flatMap(({ row, day, reversed }) => [day, reversed, ...(values.get(row) ?? []).map((value) => value.day)]), ...outside.map(({ day }) => day), ...rows.map(({ day }) => day), ...turnings.map(({ day }) => day),
  ];
  return [...new Set(changes.flatMap((day) => (day && later(day) >= finished ? [later(day)] : [])))].sort();
};

export const LOST = ['nothing_made', 'used_again'] as const;
export interface Lost {
  day: string;
  kind: (typeof LOST)[number];
  amount: bigint;
}
/**
 * Rules 131 and 132: what the order cost less what its reports are valued at, once it is finished. On each day on which that changes there is a line with the difference, so that the lines through a day add up to what it was
 * then. `rows`: all value rows of what it made. `listed`: the lines that are there. `reopened`: the day from which the order is open again, when it is. Answers all lines that there have to be.
 */
export const lost = (all: Settling, rows: MadeValue[], listed: Lost[], reopened: string): Lost[] => {
  const { order, open } = all;
  const days = order.finished_on ? changesOf(all, rows) : [reopened < open ? open : reopened];
  // What the lines say of an earlier time, when it was finished before, stays.
  const lines = listed.filter(({ day }) => day < days[0]);
  for (const on of days) {
    const left = order.finished_on ? sum(KINDS.map((kind) => costOn(all, kind, on))) - sum(rows.filter(({ day }) => day <= on).map(({ amount }) => amount)) : 0n;
    const nothing = !order.made.some((some) => counts(some, on));
    for (const kind of LOST) {
      const amount = (nothing === (kind === 'nothing_made') ? left : 0n) - sum(lines.filter((line) => line.kind === kind).map((line) => line.amount));
      if (amount) lines.push({ day: on, kind, amount });
    }
  }
  return lines;
};

/** The rows that are missing. */
export const settle = (all: Settling): MadeValue[] => {
  const { order, written, expected, open, turnings } = all;
  const later = (day: string) => (day < open ? open : day);
  const rows = [...written];
  const added: MadeValue[] = [];
  const add = (row: MadeValue) => {
    if (row.quantity === 0n && row.amount === 0n && !(row.expected && row.kind === 'material')) return;
    added.push(row);
    rows.push(row);
  };
  // ⛔ What was reversed before the job met it is valued as an average only, on all days.
  const met = new Set(written.filter(({ kind }) => kind === 'material').map(({ row }) => row));
  for (const { row, day, quantity, reversed } of order.made) {
    if (met.has(row) || reversed || !expected) continue;
    met.add(row);
    for (const kind of KINDS) add({ row, day: later(day), kind, expected: true, quantity: kind === 'material' ? quantity : 0n, amount: expected.pieces ? divided(expected[kind] * quantity, expected.pieces) : 0n });
  }
  const made = order.made.filter(({ row }) => met.has(row));
  if (!made.length) return added;

  const finished = order.finished_on && later(order.finished_on);
  // A reversal can be dated before what a Finish had added.
  const undone = made.flatMap(({ row, reversed }) => (reversed ? [later(reversed), ...rows.filter((some) => some.row === row && some.day > later(reversed)).map(({ day }) => day)] : []));
  const days = new Set([...undone, ...changesOf(all, rows)]);
  for (const on of [...days].sort()) {
    const there = (row: string, kind: Kind, is_expected: boolean) => {
      const some = rows.filter((one) => one.row === row && one.kind === kind && one.expected === is_expected && one.day <= on);
      return { quantity: sum(some.map(({ quantity }) => quantity)), amount: sum(some.map(({ amount }) => amount)) };
    };
    const bring = (row: string, kind: Kind, is_expected: boolean, to: { quantity: bigint; amount: bigint }) => {
      const now = there(row, kind, is_expected);
      const [quantity, amount] = [to.quantity - now.quantity, to.amount - now.amount];
      if (quantity !== 0n || amount !== 0n) add({ row, day: on, kind, expected: is_expected, quantity, amount });
    };
    const none = { quantity: 0n, amount: 0n };
    for (const some of made) if (some.day <= on && !counts(some, on)) for (const kind of KINDS) for (const is_expected of [true, false]) bring(some.row, kind, is_expected, none);
    if (!finished || on < finished) continue;
    const here = made.filter((some) => counts(some, on));
    const keeps = Boolean(turnings.filter(({ day }) => day <= on).at(-1)?.keeps);
    for (const kind of KINDS) {
      const shares = keeps ? here.map(() => 0n) : shared(costOn(all, kind, on), here.map(({ quantity }) => quantity));
      here.forEach(({ row }, i) => bring(row, kind, false, { quantity: 0n, amount: keeps ? 0n : shares[i] - there(row, kind, true).amount }));
    }
  }
  return added;
};
