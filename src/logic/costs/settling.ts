import { divided, sum } from '../amounts.js';
import { counts, type Making } from './circles.js';

/**
 * What the goods are worth that a work order made: rules 129 to 131 of docs/stages/04/design.md. It works with what orders.ts has read, and reads nothing itself.
 *
 * As the average of an item, it is worked out for every day from which something counts, with what is dated through that day and nothing later. The expected cost stands from the day of the report on. Finish settles it, on its
 * own day and on every later one on which the cost of the order changes.
 */
export const KINDS = ['material', 'work'] as const;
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
  written: MadeValue[];
  /** For the whole order, and for how many pieces that is. Null while it is not worked out. */
  expected: (Record<Kind, bigint> & { pieces: bigint }) | null;
  /** The first day that is not closed for accounts. */
  open: string;
  /** Whether the order used what it had made itself, on a day. */
  usesItsOwn(on: string): boolean;
}

const ALWAYS = '9999-12-31';
/** What the order cost, with everything that is dated through a day. */
export const costOn = ({ order, values, work }: Pick<Settling, 'order' | 'values' | 'work'>, kind: Kind, on = ALWAYS) =>
  kind === 'work'
    ? sum(work.filter((some) => counts(some, on)).map(({ amount }) => amount))
    : -sum(order.used.filter((some) => counts(some, on)).flatMap(({ row }) => (values.get(row) ?? []).filter(({ day }) => day <= on).map(({ amount }) => amount)));

/** The rows that are missing. */
export const settle = (all: Settling): MadeValue[] => {
  const { order, values, work, written, expected, open, usesItsOwn } = all;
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
  const days = new Set(made.flatMap(({ reversed }) => (reversed ? [later(reversed)] : [])));
  if (finished) {
    const changes = [
      finished, ...made.map(({ day }) => day), ...work.flatMap(({ day, reversed }) => [day, reversed]), ...order.used.flatMap(({ row, day, reversed }) => [day, reversed, ...(values.get(row) ?? []).map((value) => value.day)]),
      ...rows.map(({ day }) => day),
    ];
    for (const day of changes) if (day && later(day) >= finished) days.add(later(day));
  }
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
    const pieces = sum(here.map(({ quantity }) => quantity));
    const keeps = usesItsOwn(on);
    for (const kind of KINDS) {
      const cost = keeps ? 0n : costOn(all, kind, on);
      let left = cost;
      here.forEach(({ row, quantity }, i) => {
        // The one posted last takes what rounding leaves.
        const share = i === here.length - 1 ? left : divided(cost * quantity, pieces);
        left -= share;
        bring(row, kind, false, { quantity: 0n, amount: keeps ? 0n : share - there(row, kind, true).amount });
      });
    }
  }
  return added;
};
