import { decimalsOf } from '../currencies.js';
import { fromWhole, whole } from '../quantities.js';

/**
 * Amounts, prices and tax: *Words used here* and rules 53 and 55 of docs/stages/03/design.md. An amount is counted in the smallest coin of its currency, as a BigInt, and may be below zero.
 * Everything is rounded once, and half goes away from zero.
 *
 * The same as the text `AMOUNTS` of src/money/amounts.ts, which the bodies that are still texts need. test/money/shared-code.test.ts holds the two together.
 */
export const inCoins = (amount: unknown, currency: string | null) => BigInt(Math.round(Number(amount) * 10 ** decimalsOf(currency)));
export const fromCoins = (coins: bigint, currency: string | null) => Number(coins) / 10 ** decimalsOf(currency);
/** To show to a person: '1200.00', and in yen '1200'. */
export const inWords = (amount: number, currency: string | null) => amount.toFixed(decimalsOf(currency));

export const divided = (product: bigint, by: bigint) => {
  const size = (value: bigint) => (value < 0n ? -value : value);
  const rounded = (2n * size(product) + size(by)) / (2n * size(by));
  return product < 0n !== by < 0n ? -rounded : rounded;
};

export const sumOf = (amounts: (number | null | undefined)[], currency: string | null) =>
  fromCoins(amounts.reduce((sum: bigint, amount) => sum + (amount == null ? 0n : inCoins(amount, currency)), 0n), currency);

/** Quantity × price less the discount. Null without a price. */
export const amountOnBill = ({ quantity, price, discount }: { quantity: number; price: number | null; discount?: number | null }, currency: string | null) => {
  if (price == null) return null;
  const factors = [whole(quantity), whole(price), 10000 - Math.round(Number(discount ?? 0) * 100)];
  if (!factors.every((factor) => Math.abs(factor) < 1e15)) return null;
  if (factors[0] / 1e5 !== Number(quantity) || factors[1] / 1e5 !== Number(price) || (10000 - factors[2]) / 100 !== Number(discount ?? 0)) return null;
  // Counted in fourteen decimals: five of the quantity, five of the price, four of the discount.
  return fromCoins(divided(factors.reduce((product, factor) => product * BigInt(factor), 1n), 10n ** BigInt(14 - decimalsOf(currency))), currency);
};

/** The price of a bill's unit, from that of an order's unit. */
export const priceInUnit = (price: number, orderUnitHolds: number, billUnitHolds: number) =>
  fromWhole(Number(divided(BigInt(whole(price)) * BigInt(whole(billUnitHolds)), BigInt(whole(orderUnitHolds)))));

/** The tax on the sum that a rate is on. A percentage has three decimals at most. */
export const taxOn = (amount: number, percentage: number, currency: string | null) =>
  fromCoins(divided(inCoins(amount, currency) * BigInt(Math.round(percentage * 1000)), 100000n), currency);

/** An amount in the currency of the company. `rate` is how much of the other currency one unit of it buys, with twelve decimals at most. */
export const inCompanyCurrency = (amount: number, currency: string, rate: number, company: string) => {
  // The rate as it is written: 0.7 is 7 and one decimal, whatever a computer makes of it.
  const [digits, exponent = '0'] = String(rate).split('e');
  const [units, decimals = ''] = digits.split('.');
  const shift = decimals.length - Number(exponent);
  const by = BigInt(units + decimals) * 10n ** BigInt(Math.max(0, -shift)) * 10n ** BigInt(decimalsOf(currency));
  return fromCoins(divided(inCoins(amount, currency) * 10n ** BigInt(Math.max(0, shift) + decimalsOf(company)), by), company);
};
