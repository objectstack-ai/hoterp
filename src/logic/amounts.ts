import { decimalsOf } from './currencies.js';

/**
 * How amounts are rounded, shared and taxed: *Sharing an amount* and rules 53 and 55 of docs/stages/03/design.md. `inCoins`, `fromCoins`, `divided`, `shared` and `taxOfLines` answer what
 * the text `AMOUNTS` of src/money/amounts.ts does, which the bodies that are still texts need: test/costs/amounts.test.ts holds the two together.
 *
 * Amounts are counted in the smallest coin of their currency and quantities in whole hundred-thousandths, both as BigInt. So every product and quotient is exact, and rounded once, where the
 * rule rounds: half away from zero, above zero and below it.
 */

/** 12.34 USD is 1234n, and 1234 JPY is 1234n. */
export const inCoins = (amount: unknown, currency: string | null) => BigInt(Math.round(Number(amount) * 10 ** decimalsOf(currency)));
export const fromCoins = (coins: bigint, currency: string | null) => Number(coins) / 10 ** decimalsOf(currency);
/** A quantity, a price or a unit cost, all of which have five decimals at most, as a whole number of hundred-thousandths. */
export const counted = (quantity: unknown) => BigInt(Math.round(Number(quantity) * 1e5));
export const fromCounted = (count: bigint) => Number(count) / 1e5;
export const sum = (values: bigint[]) => values.reduce((total, value) => total + value, 0n);

/** `product ÷ by`, rounded half away from zero. `by` is not zero. */
export const divided = (product: bigint, by: bigint) => {
  const size = (value: bigint) => (value < 0n ? -value : value);
  const rounded = (2n * size(product) + size(by)) / (2n * size(by));
  return product < 0n !== by < 0n ? -rounded : rounded;
};

/**
 * *Sharing an amount*: the part of each quantity, in the order given. Each is the amount still left × its quantity ÷ the quantity still left, so the last one takes what rounding left and the parts
 * add up to the amount. A quantity of zero gets nothing, and so does everybody when all are zero. The quantities are all at or above zero, or all at or below it.
 */
export const shared = (amount: bigint, quantities: bigint[]) => {
  let left = amount;
  let still = sum(quantities);
  return quantities.map((quantity) => {
    if (quantity === 0n) return 0n;
    const part = divided(left * quantity, still);
    left -= part;
    still -= quantity;
    return part;
  });
};

/** `scaled('0.8', 12)` is 800000000000n: a decimal number as a whole one, exactly. A driver answers a rate as a number, which may be written as 1.2e-7, or as a text. */
export const scaled = (value: unknown, decimals: number) => {
  const [, sign, before, after = '', exponent = '0'] = /^(-?)(\d*)\.?(\d*)(?:e([+-]?\d+))?$/i.exec(String(value).trim())!;
  const digits = BigInt(sign + (before + after || '0'));
  const shift = decimals - after.length + Number(exponent);
  return shift >= 0 ? digits * 10n ** BigInt(shift) : divided(digits, 10n ** BigInt(-shift));
};

/**
 * Rule 53 for a document where nobody typed over any tax: the tax of every line, its share of the tax of its rate. That is worked out on the sum of the lines with the rate, and shared over them in line
 * order; where some of them are below zero, those share the tax on their own sum. `amount` in coins; `percentages` by the id of the rate, with three decimals at most.
 */
export const taxOfLines = (lines: { amount: bigint; tax_rate?: string | null }[], percentages: Map<string, unknown>) => {
  const taxes = lines.map(() => 0n);
  for (const rate of new Set(lines.map((line) => line.tax_rate))) {
    if (!rate) continue;
    const own = lines.map((line, at) => ({ at, amount: line.amount })).filter(({ at }) => lines[at].tax_rate === rate);
    const taxOn = (some: typeof own) => divided(sum(some.map(({ amount }) => amount)) * scaled(percentages.get(rate), 3), 100_000n);
    const [above, below] = [own.filter(({ amount }) => amount > 0n), own.filter(({ amount }) => amount < 0n)];
    const taxBelow = taxOn(below);
    for (const [some, tax] of [[above, taxOn(own) - taxBelow], [below, taxBelow]] as const)
      shared(tax, some.map(({ amount }) => amount)).forEach((part, i) => { taxes[some[i].at] = part; });
  }
  return taxes;
};
