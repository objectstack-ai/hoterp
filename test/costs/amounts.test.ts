import { describe, expect, it } from 'vitest';
import { taxOf } from '../../src/logic/money/amounts';
import { divided, fromCoins, inCoins, scaled, shared, sum, taxOfLines } from '../../src/logic/amounts';

/** The same numbers in every run. */
const random = (seed: number) => () => {
  seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
  return seed / 2_147_483_648;
};

describe('Amounts in functions', () => {
  it('are taxed as a bill is', () => {
    const next = random(3);
    const upTo = (most: number) => Math.floor(next() * most);
    for (let i = 0; i < 500; i++) {
      const currency = ['USD', 'JPY', 'KWD'][upTo(3)];
      const percentages = new Map([['a', 7.25], ['b', upTo(100_000) / 1000], ['none', 0]]);
      const lines = Array.from({ length: upTo(7) }, () => ({ amount: (upTo(200_000) - 60_000) / 100, tax_rate: ['a', 'b', 'none', null][upTo(4)] }));
      const taxes = taxOfLines(lines.map((line) => ({ ...line, amount: inCoins(line.amount, currency) })), percentages);
      expect(taxes.map((tax) => fromCoins(tax, currency))).toEqual(taxOf(lines, percentages, currency).ofLines);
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
