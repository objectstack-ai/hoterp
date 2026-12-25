import { describe, expect, it } from 'vitest';
import { amountOnBill, divided, fromCoins, inCoins, priceInUnit, sumOf, taxOfLines, taxOn } from '../../src/logic/money/amounts';
import { lastConfirmed, type Billable } from '../../src/logic/money/goods-lines';
import { AMOUNTS } from '../../src/money/amounts';
import { LAST_CONFIRMED } from '../../src/money/to-bill';
import { DECIMALS_OF } from '../../src/posting/pricing';
import { QUANTITIES } from '../../src/posting/quantities';

/**
 * Until the last body of money is a function, amounts are worked out in two places: in src/logic/money, and by the texts of src/money. This runs both on the same input. ⛔ Who changes one of them changes
 * the other. With the last body that needs a text, the text and its test here go.
 */
const texts = new Function(`${QUANTITIES}${DECIMALS_OF}${AMOUNTS}${LAST_CONFIRMED}\nreturn { inCoins, fromCoins, divided, sumOf, amountOnBill, priceInUnit, taxOf, lastConfirmed };`)();

/** Numbers that look random and are the same in every run. */
const numbers = (seed: number) => () => {
  seed = (seed * 48_271) % 2_147_483_647;
  return seed / 2_147_483_647;
};
const CURRENCIES = ['USD', 'JPY', 'KWD'];

describe('Amounts are the same in functions and in texts', () => {
  const random = numbers(7);
  const some = <T>(from: T[]) => from[Math.floor(random() * from.length)];
  const amount = (decimals: number, size = 100_000) => Math.round((random() - 0.3) * size * 10 ** decimals) / 10 ** decimals;

  it('coins, sums and rounded divisions', () => {
    for (let i = 0; i < 2000; i++) {
      const currency = some(CURRENCIES);
      const amounts = [amount(3), null, amount(2), undefined, amount(0)];
      expect(sumOf(amounts, currency)).toBe(texts.sumOf(amounts, currency));
      expect(fromCoins(inCoins(amounts[0], currency), currency)).toBe(texts.fromCoins(texts.inCoins(amounts[0], currency), currency));
      const [product, by] = [BigInt(Math.round(amount(0, 1e9))), BigInt(1 + Math.floor(random() * 50)) * (random() < 0.5 ? -1n : 1n)];
      expect(divided(product, by)).toBe(texts.divided(product, by));
    }
  });

  it('what a line comes to, its price in another unit, and the tax', () => {
    for (let i = 0; i < 2000; i++) {
      const currency = some(CURRENCIES);
      const line = { quantity: amount(some([0, 2, 5, 6]), 1000), price: some([null, amount(some([2, 5]), 5000)]), discount: some([undefined, null, 0, 12.5, 33.33]) };
      const net = amountOnBill(line, currency);
      expect(net, JSON.stringify(line)).toBe(texts.amountOnBill(line, currency));
      const prices = [amount(5, 1000), some([1, 200, 3.78541]), some([1, 12, 0.5])] as const;
      expect(priceInUnit(...prices)).toBe(texts.priceInUnit(...prices));
      const percentage = some([0, 7, 19, 8.875]);
      expect(taxOn(net ?? 0, percentage, currency)).toBe(texts.taxOf([{ amount: net, tax_rate: 'T' }], new Map([['T', percentage]]), currency).rows[0].tax);
    }
  });

  it('the tax of each line of a bill', () => {
    const percentages = new Map([['T', 19], ['R', 7.125], ['N', 0]]);
    for (let i = 0; i < 2000; i++) {
      const currency = some(CURRENCIES);
      const lines = Array.from({ length: Math.floor(random() * 6) }, () => ({ amount: some([null, 0, amount(some([0, 2]), 500)]), tax_rate: some([null, 'T', 'T', 'R', 'N']) }));
      expect(taxOfLines(lines, percentages, currency), JSON.stringify(lines)).toEqual(texts.taxOf(lines, percentages, currency).ofLines);
    }
  });

  it('a line as it was last confirmed', () => {
    const base = { item: 'I', quantity: 3, unit: 'BOX', base_unit: 'PC', base_units_per_unit: 12, price: 5, discount: 0, tax_rate: 'T', unit_changed: false };
    const before = { confirmed_quantity: null, confirmed_unit: null, confirmed_price: null, confirmed_discount: null, confirmed_tax_rate: null };
    const confirmed = { confirmed_quantity: 2, confirmed_unit: 'PC', confirmed_price: 1, confirmed_discount: 10, confirmed_tax_rate: null };
    for (const line of [{ ...base, ...before }, { ...base, ...before, unit_changed: true }, { ...base, ...before, unit: 'PC' }, { ...base, ...confirmed }, { ...base, ...confirmed, confirmed_unit: 'BOX', unit_changed: true }])
      expect(lastConfirmed(line as Billable)).toEqual(texts.lastConfirmed(line));
  });
});
