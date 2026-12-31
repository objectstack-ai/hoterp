import { counted, divided, inCoins, scaled, shared, sum } from '../amounts.js';
import { decimalsOf } from '../currencies.js';
import { layBills, type BilledGoods } from './billed.js';
import type { AddedCost } from './cost-entries.js';
import { costSet, type SetCost } from './set-costs.js';

/**
 * What a receipt costs on a day: rules 73 to 75 of docs/stages/03/design.md. It works with what value-rows.ts has read, and reads nothing itself. ⛔ Whatever it answers for a day depends only on what is
 * dated through that day: so every day is right by itself.
 *
 * Quantities are counted in hundred-thousandths of the base unit, and amounts in coins of the company's currency. Days are YYYY-MM-DD.
 */

/** The row of the stock ledger with which goods came in, and what became of them. */
export interface CameIn {
  /** The id of that row. */
  ledger: string;
  /** The line of the receipt or of the movement. */
  line: string;
  /** What came in, by that row. The line can name another item (#768). */
  item: string;
  day: string;
  quantity: bigint;
  /** The day from which its reversal counts. */
  reversed: string | null;
  /** The posted returns that name the line. */
  returns: { day: string; quantity: bigint; reversed: string | null }[];
  set: SetCost[];
  added: AddedCost[];
}
/** A row of `erp_purchase_order_cost`. */
export interface OrderCost {
  from: string;
  /** Empty when the line had no price. */
  amount: unknown;
  currency: string;
  ordered: unknown;
  rate: unknown;
}
/** What the goods of one row of the ledger are worth: what is still expected, and what is final. The quantity is the part that has the cost. */
export interface Worth {
  expected: { quantity: bigint; amount: bigint };
  final: { quantity: bigint; amount: bigint };
}

const counts = (thing: { day: string; reversed: string | null }, day: string) => thing.day <= day && !(thing.reversed && thing.reversed <= day);
/** What a receipt line *keeps*: its quantity less posted returns that name it, and nothing when it is reversed. */
export const keeps = (goods: CameIn, day: string) =>
  counts(goods, day) ? goods.quantity - sum(goods.returns.filter((back) => counts(back, day)).map(({ quantity }) => quantity)) : 0n;

/** Of goods that all went back, or whose receipt was reversed: the day on which the last of them went, and whether the line kept any at the end of a day before. Null while it keeps some. */
export const goneOn = (goods: CameIn): { day: string; were_here: boolean } | null => {
  const days = [goods, ...goods.returns].flatMap(({ day, reversed }) => (reversed ? [day, reversed] : [day])).sort();
  if (keeps(goods, days[days.length - 1])) return null;
  const here = days.filter((day) => keeps(goods, day) > 0n).pop();
  return { day: here ? days.find((day) => day > here)! : days[0], were_here: Boolean(here) };
};

/** The row in force on a day. The first one of a line holds for every earlier day too, and of one day the last one. `costs` are in the order in which they were confirmed. */
export const costInForce = (costs: OrderCost[], day: string): OrderCost | undefined => {
  const begun = costs.filter(({ from }) => from <= day);
  // A later Confirm is never dated before an earlier one.
  return begun.length ? begun[begun.length - 1] : costs[0];
};
/** The part of the order line's cost that `quantity` has, converted and rounded once, or null when the line has none. */
export const expectedFor = (cost: OrderCost | undefined, quantity: bigint, company: string): bigint | null => {
  if (!cost || cost.amount == null || counted(cost.ordered) === 0n) return null;
  const product = inCoins(cost.amount, cost.currency) * quantity * 10n ** BigInt(decimalsOf(company) + 12);
  return divided(product, counted(cost.ordered) * scaled(cost.rate, 12) * 10n ** BigInt(decimalsOf(cost.currency)));
};

/** Rule 74: what all goods that came in for one order line are worth on a day. `goods` are in the order in which they were posted, and so is the answer. */
export const worthForOrder = (goods: CameIn[], costs: OrderCost[], bills: BilledGoods[], company: string, day: string): Worth[] => {
  const kept = goods.map((some) => keeps(some, day));
  const laid = layBills(bills, kept, day);
  const open = kept.map((quantity, i) => quantity - laid.quantities[i]);
  const expected = expectedFor(costInForce(costs, day), sum(open), company);
  const parts = expected === null ? null : shared(expected, open);
  return goods.map((some, i) => {
    // A set cost holds on the days on which the order line has no price (rule 75).
    const set = parts ? null : costOfOpenPart(costSet(some.set, kept[i], company, day), open[i], kept[i]);
    const amount = parts ? parts[i] : set;
    return { expected: amount === null ? { quantity: 0n, amount: 0n } : { quantity: open[i], amount }, final: { quantity: laid.quantities[i], amount: laid.amounts[i] } };
  });
};
const costOfOpenPart = (whole: bigint | null, open: bigint, all: bigint) => (whole === null || all === 0n ? null : divided(whole * open, all));

/** What was typed on the line of a movement. */
export interface PlainLine {
  /** In the unit of the line, as the unit cost is. */
  quantity: unknown;
  unit_cost: unknown;
  /** Bought from a supplier, whose bill is still to come. */
  to_be_billed: boolean;
}
/** Rule 75: what goods are worth on a day that a movement brought in without an order. */
export const worthOfPlain = (goods: CameIn, line: PlainLine, bills: BilledGoods[], company: string, day: string): Worth => {
  const kept = keeps(goods, day);
  const laid = layBills(bills, [kept], day);
  const open = kept - laid.quantities[0];
  const final = { quantity: laid.quantities[0], amount: laid.amounts[0] };
  const typed = line.unit_cost == null ? null : divided(counted(line.quantity) * counted(line.unit_cost), 10n ** BigInt(10 - decimalsOf(company)));
  const amount = costOfOpenPart(costSet(goods.set, kept, company, day), open, kept) ?? costOfOpenPart(typed, open, goods.quantity);
  if (amount === null || kept === 0n) return { expected: { quantity: 0n, amount: 0n }, final };
  const own = { quantity: open, amount };
  if (line.to_be_billed) return { expected: own, final };
  return { expected: { quantity: 0n, amount: 0n }, final: { quantity: final.quantity + open, amount: final.amount + amount } };
};

/** Goods that a count found cost nothing that anybody typed, and no supplier bills them. */
export const worthOfFound = (goods: CameIn, company: string, day: string): Worth => {
  const kept = keeps(goods, day);
  const set = costSet(goods.set, kept, company, day);
  return { expected: { quantity: 0n, amount: 0n }, final: set === null ? { quantity: 0n, amount: 0n } : { quantity: kept, amount: set } };
};
/** Rule 76: what was added to the cost of goods. It stays in full with what they keep, and is off while they keep nothing. */
export const addedTo = (goods: CameIn, day: string): Worth => ({
  expected: { quantity: 0n, amount: 0n },
  final: { quantity: 0n, amount: keeps(goods, day) === 0n ? 0n : sum(goods.added.filter((cost) => counts(cost, day)).map(({ share }) => share)) },
});

/** What there is already of a row of the ledger: the sum of its value rows of one day and one kind, *price* or *added*. */
export interface Written {
  ledger: string;
  day: string;
  expected: boolean;
  quantity: bigint;
  amount: bigint;
}
/**
 * The rows that are missing, so that all of a ledger row dated through a day add up to what `worthOn` answers for that day. Nothing is dated before `open`, the first day that is not closed for accounts:
 * what would be takes that day (rule 73). `days` are those from which anything about the goods counts.
 */
export const missing = (ledgers: string[], days: string[], open: string, written: Written[], worthOn: (day: string) => Worth[]): Written[] => {
  const added: Written[] = [];
  const all = [...written];
  const from = [...new Set([...days, ...written.map(({ day }) => day)].map((day) => (day < open ? open : day)))].sort();
  for (const day of from) {
    const worth = worthOn(day);
    ledgers.forEach((ledger, i) => {
      for (const expected of [true, false]) {
        const target = expected ? worth[i].expected : worth[i].final;
        const there = all.filter((row) => row.ledger === ledger && row.expected === expected && row.day <= day);
        const row = { ledger, day, expected, quantity: target.quantity - sum(there.map(({ quantity }) => quantity)), amount: target.amount - sum(there.map(({ amount }) => amount)) };
        if (row.quantity === 0n && row.amount === 0n) continue;
        added.push(row);
        all.push(row);
      }
    });
  }
  return added;
};
