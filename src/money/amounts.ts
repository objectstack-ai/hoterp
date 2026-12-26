/**
 * How amounts are rounded, shared and taxed, and when a bill is due: *Sharing an amount* and rules 53 and 54 of docs/stages/03/design.md. The
 * source text goes behind `QUANTITIES` and either `PRICING` or `DECIMALS_OF`, because a body cannot import. ⛔ Never copy it by hand.
 *
 * Amounts are counted in the smallest coin of their currency and quantities in whole hundred-thousandths, both as BigInt. So every product and
 * quotient is exact, and rounded once, where the rule rounds: half away from zero, above zero and below it.
 */
export interface Amounts {
  /** 12.34 USD is 1234n, and 1234 JPY is 1234n. */
  inCoins(amount: number, currency: string): bigint;
  fromCoins(coins: bigint, currency: string): number;
  /** `product ÷ by`, rounded half away from zero. `by` is not zero. */
  divided(product: bigint, by: bigint): bigint;
  /**
   * *Sharing an amount*: the part of each quantity, in the order given. Each is the amount still left × its quantity ÷ the quantity still left, so the
   * last one takes what rounding left and the parts add up to the amount. A quantity of zero gets nothing, and so does everybody when all are zero.
   * The quantities are all at or above zero, or all at or below it.
   */
  shared(amount: bigint, quantities: bigint[]): bigint[];
  /**
   * Quantity × price less the discount, rounded to the decimals of the currency. As `amountOf` in src/posting/pricing.ts, for a bill, where a line without goods may have a
   * quantity below zero (rule 51). Null without a price, and for what the platform refuses anyway: no number, or too many digits or decimals.
   */
  amountOnBill(line: { quantity: number; price: number | null; discount?: number | null }, currency: string): number | null;
  /**
   * The price of a line in another unit than the order's (rule 51): the price ÷ the base units of the order line's unit × those of the bill line's, rounded to
   * 5 decimals.
   */
  priceInUnit(price: number, orderUnitHolds: number, billUnitHolds: number): number;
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
  taxOf(
    lines: { amount: number; tax_rate?: string | null }[], percentages: Map<string, number>, currency: string, typed?: Map<string, number>,
  ): { rows: { tax_rate: string; percentage: number; taxed: number; tax: number }[]; ofLines: number[] };
  /** The sum of amounts, exactly. Empty ones are left out. */
  sumOf(amounts: (number | null | undefined)[], currency: string): number;
  /** Rule 54: the day a bill dated `day` is due, both as YYYY-MM-DD. Without terms that is its own day. */
  dueOn(day: string, terms?: { days: number; from_end_of_month: boolean } | null): string;
}

/**
 * For whatever takes an amount of money that a person types: `refuseDecimals(amount, currency)` refuses one with more decimals than its currency with `AMOUNT_DECIMALS`. It is not rounded: a list with such a
 * number has another mistake behind it, and rounded it would not add up any more. An amount that is empty passes. Behind `AMOUNTS`; whoever takes it declares the refusal.
 */
export const TYPED_AMOUNTS = `
const refuseDecimals = (amount, currency) => {
  if (amount == null || fromCoins(inCoins(amount, currency), currency) === Number(amount)) return;
  const decimals = decimalsOf(currency);
  throw { code: 'AMOUNT_DECIMALS', ...(decimals ? {} : { reason: 'none' }), params: { amount: String(Number(amount)), currency, decimals: String(decimals) } };
};
`;
export const AMOUNTS = `
const inCoins = (amount, currency) => BigInt(Math.round(Number(amount) * 10 ** decimalsOf(currency)));
const fromCoins = (coins, currency) => Number(coins) / 10 ** decimalsOf(currency);
const divided = (product, by) => {
  const size = (value) => (value < 0n ? -value : value);
  const rounded = (2n * size(product) + size(by)) / (2n * size(by));
  return product < 0n !== by < 0n ? -rounded : rounded;
};
const shared = (amount, quantities) => {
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
const amountOnBill = ({ quantity, price, discount }, currency) => {
  if (price == null) return null;
  const factors = [whole(quantity), whole(price), 10000 - Math.round(Number(discount ?? 0) * 100)];
  if (!factors.every((factor) => Math.abs(factor) < 1e15)) return null;
  if (factors[0] / 1e5 !== Number(quantity) || factors[1] / 1e5 !== Number(price) || (10000 - factors[2]) / 100 !== Number(discount ?? 0)) return null;
  // Counted in fourteen decimals: five of the quantity, five of the price, four of the discount.
  return fromCoins(divided(factors.reduce((product, factor) => product * BigInt(factor), 1n), 10n ** BigInt(14 - decimalsOf(currency))), currency);
};
const priceInUnit = (price, orderUnitHolds, billUnitHolds) =>
  fromWhole(Number(divided(BigInt(whole(price)) * BigInt(whole(billUnitHolds)), BigInt(whole(orderUnitHolds)))));
const taxOf = (lines, percentages, currency, typed = new Map()) => {
  const ofLines = lines.map(() => 0n);
  const rates = new Map();
  lines.forEach(({ amount, tax_rate }, at) => {
    if (tax_rate) rates.set(tax_rate, [...(rates.get(tax_rate) ?? []), { at, amount: inCoins(amount ?? 0, currency) }]);
  });
  const rows = [...rates].map(([tax_rate, own]) => {
    const percentage = Number(percentages.get(tax_rate));
    // A percentage has three decimals at most.
    const taxOn = (some) => divided(some.reduce((sum, { amount }) => sum + amount, 0n) * BigInt(Math.round(percentage * 1000)), 100000n);
    const tax = typed.has(tax_rate) ? inCoins(typed.get(tax_rate), currency) : taxOn(own);
    const [above, below] = [own.filter(({ amount }) => amount > 0n), own.filter(({ amount }) => amount < 0n)];
    const taxBelow = above.length ? taxOn(below) : tax;
    for (const [some, theirs] of [[above, tax - taxBelow], [below, taxBelow]])
      shared(theirs, some.map(({ amount }) => amount)).forEach((part, i) => { ofLines[some[i].at] = part; });
    return { tax_rate, percentage, taxed: fromCoins(own.reduce((sum, { amount }) => sum + amount, 0n), currency), tax: fromCoins(tax, currency) };
  });
  return { rows, ofLines: ofLines.map((tax) => fromCoins(tax, currency)) };
};
const sumOf = (amounts, currency) => fromCoins(amounts.reduce((sum, amount) => sum + (amount == null ? 0n : inCoins(amount, currency)), 0n), currency);
const dueOn = (day, terms) => {
  const [year, month, date] = String(day).slice(0, 10).split('-').map(Number);
  // Day 0 of the next month is the last one of this month.
  const from = terms?.from_end_of_month ? Date.UTC(year, month, 0) : Date.UTC(year, month - 1, date);
  return new Date(from + Number(terms?.days ?? 0) * 86_400_000).toISOString().slice(0, 10);
};
`;
