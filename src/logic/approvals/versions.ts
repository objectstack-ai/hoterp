import { counted, fromCounted } from '../amounts.js';
import type { Row } from '../context.js';
import { lastConfirmed } from '../money/to-bill.js';
import { whole } from '../quantities.js';

/**
 * A document as rule 346 of docs/stages/07/design.md compares it: *what is asked for*, *what was approved* and *what went on last* are three of these. ⛔ They are kept, so what is in one is never
 * renamed: an approval of last year is read with the code of today.
 */
type Quantity = number;
/** A line of any of the documents. */
export type Line = Record<string, any>;
/** A line of an order: its number, item, base quantity, price or null, discount in percent, and what its unit holds in base units. Short, because a document has up to 500 and is kept three times. */
type OrderLineOf = [line: number, item: string, base_quantity: Quantity, price: number | null, discount: number, holds: number];
export interface OrderVersion {
  party: string | null;
  currency: string | null;
  /** With tax, of a purchase order. */
  total?: number;
  lines: OrderLineOf[];
}
/** A line of a request that says in words what is needed. `item` is what Purchasing set on it after it was submitted. */
export interface WordsLine {
  line: number;
  description: string;
  unit: string | null;
  quantity: Quantity;
}
export interface RequestVersion {
  /** The base quantity of each item. */
  items: Record<string, Quantity>;
  words: WordsLine[];
}
export interface MovementVersion {
  type: string;
  reason: string | null;
  customer: string | null;
  supplier: string | null;
  from: string | null;
  to: string | null;
  items: Record<string, Quantity>;
}
export type Version = OrderVersion | RequestVersion | MovementVersion;
/** A request also keeps who asked, because whoever asks does not decide, and `own`: those of the row that counted who were active and *Approver*, where *Their Own Documents Too* was on then. */
export type Asked<V = Version> = V & { asked_by?: string; own?: string[] };

const sums = (lines: { item: string; base_quantity: unknown }[]) => {
  const items = new Map<string, bigint>();
  for (const { item, base_quantity } of lines) items.set(item, (items.get(item) ?? 0n) + counted(base_quantity));
  return Object.fromEntries([...items].map(([item, count]) => [item, fromCounted(count)]));
};

/** `lines` as the document will have them, with the base quantity and what the unit holds. */
export const versionOfOrder = (order: { party: string | null; currency: string | null; total_with_tax?: unknown }, lines: Line[]): OrderVersion => ({
  party: order.party, currency: order.currency, ...(order.total_with_tax === undefined ? {} : { total: Number(order.total_with_tax) }),
  lines: lines.map(({ line_number, item, base_quantity, price, discount, base_units_per_unit }) =>
    [Number(line_number), item, Number(base_quantity), price == null ? null : Number(price), Number(discount ?? 0), Number(base_units_per_unit)]),
});
/**
 * An order that was confirmed before this part was installed has kept no version, but its lines have what they were confirmed with. What a unit held then is not known when the unit was changed since:
 * then it is what the quantities of that Confirm say.
 */
export const confirmedLines = (lines: Line[]): Line[] =>
  lines.filter((line) => line.confirmed && line.confirmed_quantity != null).map((line) => {
    const { holds, quantity, price, discount, tax_rate, line_number, item } = lastConfirmed(line as Row);
    const base_quantity = line.ordered_quantity;
    return { line_number, item, quantity, price, discount, tax_rate, base_quantity, base_units_per_unit: holds ?? (whole(quantity) > 0 ? Number(base_quantity) / Number(quantity) : 1) };
  });

const wordsOf = ({ line_number, description, unit, quantity }: Line): WordsLine => ({ line: Number(line_number), description: String(description ?? '').trim(), unit: unit || null, quantity: Number(quantity) });
/** `lines` with the base quantity of those that have an item. */
export const versionOfRequest = (lines: Line[]): RequestVersion => ({
  items: sums(lines.filter((line) => line.item) as { item: string; base_quantity: unknown }[]), words: lines.filter((line) => !line.item).map(wordsOf),
});
export const versionOfMovement = (movement: Omit<MovementVersion, 'items'>, lines: { item: string; base_quantity: unknown }[]): MovementVersion => ({ ...movement, items: sums(lines) });

const atMost = (now: Record<string, Quantity>, before: Record<string, Quantity>) => Object.entries(now).every(([item, quantity]) => counted(quantity) <= counted(before[item] ?? 0));

/** -1, 0 or 1: how the price of the first line, after its discount and for one base unit, compares with that of the second. Exact: nothing is divided. */
const comparePrices = ([, , , price, discount, holds]: OrderLineOf, [, , , otherPrice, otherDiscount, otherHolds]: OrderLineOf) => {
  const net = (one: number | null, percent: number, other: number) => counted(one) * (10_000n - BigInt(Math.round(percent * 100))) * counted(other);
  const [a, b] = [net(price, discount, otherHolds), net(otherPrice, otherDiscount, holds)];
  return a < b ? -1 : a > b ? 1 : 0;
};
/** Rule 346 for an order: the same as `before`, or less of it. */
export const coversOrder = (kind: 'purchase_order' | 'sales_order', before: OrderVersion, now: OrderVersion): boolean => {
  if (before.party !== now.party || before.currency !== now.currency) return false;
  if (kind === 'purchase_order' && !(counted(now.total) <= counted(before.total))) return false;
  const lines = new Map(before.lines.map((line) => [line[0], line]));
  return now.lines.every((line) => {
    const was = lines.get(line[0]);
    if (!was || was[1] !== line[1] || counted(line[2]) > counted(was[2])) return false;
    if (was[3] === null || line[3] === null) return was[3] === line[3];
    const compared = comparePrices(line, was);
    return kind === 'purchase_order' ? compared <= 0 : compared >= 0;
  });
};
/** For a request. `lines` are those that it has now, as for `versionOfRequest`. */
export const coversRequest = (before: RequestVersion, lines: Line[]): boolean => {
  const words = new Map(before.words.map((line) => [line.line, line]));
  const inWords = lines.filter((line) => !line.item || words.has(Number(line.line_number)));
  // Without a unit in the request, Set Item writes the base unit of the item on the line.
  const same = (line: Line) => {
    const [was, is] = [words.get(Number(line.line_number)), wordsOf(line)];
    return Boolean(was) && (!line.item || Boolean(line.item_set)) && was!.description === is.description && (was!.unit ?? (line.item_set ? line.base_unit : null)) === is.unit && counted(is.quantity) <= counted(was!.quantity);
  };
  return inWords.every(same) && atMost(versionOfRequest(lines.filter((line) => !inWords.includes(line))).items, before.items);
};
export const coversMovement = (before: MovementVersion, now: MovementVersion): boolean =>
  (['type', 'reason', 'customer', 'supplier', 'from', 'to'] as const).every((field) => (before[field] ?? null) === (now[field] ?? null)) && atMost(now.items, before.items);
