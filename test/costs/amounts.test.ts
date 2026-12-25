import { describe, expect, it } from 'vitest';
import { AMOUNTS } from '../../src/money/amounts';
import { DECIMALS_OF } from '../../src/posting/pricing';
import { QUANTITIES } from '../../src/posting/quantities';
import { divided, fromCoins, inCoins, scaled, shared, sum, taxOfLines } from '../../src/logic/amounts';

/** The text that the bodies of actions have in front of them. */
const text = new Function(`${QUANTITIES}${DECIMALS_OF}${AMOUNTS} return { inCoins, fromCoins, divided, shared, taxOf };`)();
/** The same numbers in every run. */
const random = (seed: number) => () => {
  seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
  return seed / 2_147_483_648;
};

describe('Amounts in functions', () => {
  it('are rounded, shared and taxed as in the text that bodies use', () => {
    const next = random(3);
    const upTo = (most: number) => Math.floor(next() * most);
    for (let i = 0; i < 500; i++) {
      const currency = ['USD', 'JPY', 'KWD'][upTo(3)];
      const amount = upTo(2_000_000) / 1000 - 1000;
      expect(inCoins(amount, currency)).toBe(text.inCoins(amount, currency));
      expect(fromCoins(inCoins(amount, currency), currency)).toBe(text.fromCoins(text.inCoins(amount, currency), currency));
      const [product, by] = [BigInt(upTo(1e9) - 5e8), BigInt(upTo(2000) - 1000) || 7n];
      expect(divided(product, by)).toBe(text.divided(product, by));
      const quantities = Array.from({ length: upTo(6) }, () => BigInt(upTo(4)));
      expect(shared(product, quantities)).toEqual(text.shared(product, quantities));

      const percentages = new Map([['a', 7.25], ['b', upTo(100_000) / 1000], ['none', 0]]);
      const lines = Array.from({ length: upTo(7) }, () => ({ amount: (upTo(200_000) - 60_000) / 100, tax_rate: ['a', 'b', 'none', null][upTo(4)] }));
      const taxes = taxOfLines(lines.map((line) => ({ ...line, amount: inCoins(line.amount, currency) })), percentages);
      expect(taxes.map((tax) => fromCoins(tax, currency))).toEqual(text.taxOf(lines, percentages, currency).ofLines);
    }
  });

  it('share an amount to its last coin', () => {
    expect(shared(1000n, [1n, 1n, 1n])).toEqual([333n, 334n, 333n]);
    expect(sum(shared(-1000n, [3n, 0n, 4n]))).toBe(-1000n);
    expect(shared(5n, [0n, 0n])).toEqual([0n, 0n]);
  });

  it('read a rate to its last decimal, however a driver writes it', () => {
    expect(scaled(0.784, 12)).toBe(784_000_000_000n);
    expect(scaled('0.784000000000', 12)).toBe(784_000_000_000n);
    expect(scaled(1.2e-7, 12)).toBe(120_000n);
    expect(scaled('16250.5', 12)).toBe(16_250_500_000_000_000n);
    expect(scaled(1e21, 0)).toBe(10n ** 21n);
    expect(scaled('0.0000000000005', 12)).toBe(1n);
  });
});
