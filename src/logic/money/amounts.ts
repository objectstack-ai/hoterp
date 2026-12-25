import { decimalsOf } from '../currencies.js';
import { fromWhole, whole } from '../quantities.js';

/**
 * How amounts are rounded, shared and taxed, and when a bill is due: *Sharing an amount* and rules 53 and 54 of docs/stages/03/design.md.
 *
 * Amounts are counted in the smallest coin of their currency and quantities in whole hundred-thousandths, both as BigInt. So every product and
 * quotient is exact, and rounded once, where the rule rounds: half away from zero, above zero and below it.
 */
type Currency = string | null;

/** 12.34 USD is 1234n, and 1234 JPY is 1234n. */
export const inCoins = (amount: number, currency: Currency) => BigInt(Math.round(Number(amount) * 10 ** decimalsOf(currency)));
export const fromCoins = (coins: bigint, currency: Currency) => Number(coins) / 10 ** decimalsOf(currency);

const size = (value: bigint) => (value < 0n ? -value : value);
/** `product ÷ by`, rounded half away from zero. `by` is not zero. */
export const divided = (product: bigint, by: bigint) => {
  const rounded = (2n * size(product) + size(by)) / (2n * size(by));
  return product < 0n !== by < 0n ? -rounded : rounded;
};

/**
 * *Sharing an amount*: the part of each quantity, in the order given. Each is the amount still left × its quantity ÷ the quantity still left, so the
 * last one takes what rounding left and the parts add up to the amount. A quantity of zero gets nothing, and so does everybody when all are zero.
 * The quantities are all at or above zero, or all at or below it.
 */
export const shared = (amount: bigint, quantities: bigint[]) => {
  let left = amount;
  let still = quantities.reduce((sum, quantity) => sum + quantity, 0n);
  return quantities.map((quantity) => {
    if (quantity === 0n) return 0n;
    const part = divided(left * quantity, still);
    left -= part;
    still -= quantity;
    return part;
  });
};

/**
 * Quantity × price less the discount, rounded to the decimals of the currency. As `amountOf` in src/logic/orders/pricing.ts, for a bill, where a line without goods may have a
 * quantity below zero (rule 51). Null without a price, and for what the platform refuses anyway: no number, or too many digits or decimals.
 */
export const amountOnBill = ({ quantity, price, discount }: { quantity: number; price: number | null; discount?: number | null }, currency: Currency): number | null => {
  if (price == null) return null;
  const factors = [whole(quantity), whole(price), 10000 - Math.round(Number(discount ?? 0) * 100)];
  if (!factors.every((factor) => Math.abs(factor) < 1e15)) return null;
  if (factors[0] / 1e5 !== Number(quantity) || factors[1] / 1e5 !== Number(price) || (10000 - factors[2]) / 100 !== Number(discount ?? 0)) return null;
  // Counted in fourteen decimals: five of the quantity, five of the price, four of the discount.
  return fromCoins(divided(factors.reduce((product, factor) => product * BigInt(factor), 1n), 10n ** BigInt(14 - decimalsOf(currency))), currency);
};

/**
 * The price of a line in another unit than the order's (rule 51): the price ÷ the base units of the order line's unit × those of the bill line's, rounded to
 * 5 decimals.
 */
export const priceInUnit = (price: number, orderUnitHolds: number, billUnitHolds: number) =>
  fromWhole(Number(divided(BigInt(whole(price)) * BigInt(whole(billUnitHolds)), BigInt(whole(orderUnitHolds)))));

export interface Taxed {
  amount: number | null;
  tax_rate?: string | null;
}
/**
 * Rule 53: the tax of a document. `percentages` has the percentage of each rate by its id. The lines are in line order, and one without a rate has no tax.
 *
 * - `rows`: one for each rate, in the order in which the lines name them first: the amounts added up, × the percentage, rounded.
 * - `ofLines`: the tax of every line, its share of that. Where a rate has lines above and below zero, those below share the tax on their own sum, and
 *   those above share the rest.
 *
 * `typed` has the tax of a rate where a person typed it over to match the supplier's paper (rule 69). ⛔ Not for a credit: there the tax of a line comes from the line that
 * it credits (rule 57), and only the lines that name nothing go in here.
 */
export const taxOf = (lines: Taxed[], percentages: Map<string, number>, currency: Currency, typed = new Map<string, number>()) => {
  const ofLines = lines.map(() => 0n);
  const rates = new Map<string, { at: number; amount: bigint }[]>();
  lines.forEach(({ amount, tax_rate }, at) => {
    if (tax_rate) rates.set(tax_rate, [...(rates.get(tax_rate) ?? []), { at, amount: inCoins(amount ?? 0, currency) }]);
  });
  const rows = [...rates].map(([tax_rate, own]) => {
    const percentage = Number(percentages.get(tax_rate));
    // A percentage has three decimals at most.
    const taxOn = (some: typeof own) => divided(some.reduce((sum, { amount }) => sum + amount, 0n) * BigInt(Math.round(percentage * 1000)), 100000n);
    const tax = typed.has(tax_rate) ? inCoins(typed.get(tax_rate)!, currency) : taxOn(own);
    const [above, below] = [own.filter(({ amount }) => amount > 0n), own.filter(({ amount }) => amount < 0n)];
    const taxBelow = above.length ? taxOn(below) : tax;
    for (const [some, theirs] of [[above, tax - taxBelow], [below, taxBelow]] as const)
      shared(theirs, some.map(({ amount }) => amount)).forEach((part, i) => { ofLines[some[i].at] = part; });
    return { tax_rate, percentage, taxed: fromCoins(own.reduce((sum, { amount }) => sum + amount, 0n), currency), tax: fromCoins(tax, currency) };
  });
  return { rows, ofLines: ofLines.map((tax) => fromCoins(tax, currency)) };
};

/** The sum of amounts, exactly. Empty ones are left out. */
export const sumOf = (amounts: (number | null | undefined)[], currency: Currency) =>
  fromCoins(amounts.reduce<bigint>((sum, amount) => sum + (amount == null ? 0n : inCoins(amount, currency)), 0n), currency);

/** Rule 54: the day a bill dated `day` is due, both as YYYY-MM-DD. Without terms that is its own day. */
export const dueOn = (day: string, terms?: { days?: number | null; from_end_of_month?: boolean | null } | null) => {
  const [year, month, date] = String(day).slice(0, 10).split('-').map(Number);
  // Day 0 of the next month is the last one of this month.
  const from = terms?.from_end_of_month ? Date.UTC(year, month, 0) : Date.UTC(year, month - 1, date);
  return new Date(from + Number(terms?.days ?? 0) * 86_400_000).toISOString().slice(0, 10);
};
