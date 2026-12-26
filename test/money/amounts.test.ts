import { describe, expect, it } from 'vitest';
import * as counting from '../../src/logic/amounts';
import * as functions from '../../src/logic/money/amounts';
import { AMOUNTS, TYPED_AMOUNTS, type Amounts } from '../../src/money/amounts';
import { DECIMALS_OF, PRICING } from '../../src/posting/pricing';
import { QUANTITIES } from '../../src/posting/quantities';

/** The text that the hooks of bills and orders use, by itself. The buttons have the same as functions. ⛔ Who changes one of the two changes the other. */
type Both = Amounts & { refuseDecimals(amount: unknown, currency: string): void };
const NAMES = '{ inCoins, fromCoins, divided, shared, amountOnBill, priceInUnit, taxOf, sumOf, dueOn, refuseDecimals }';
const read = (decimals: string) => new Function(`${QUANTITIES}${decimals}${AMOUNTS}${TYPED_AMOUNTS}\nreturn ${NAMES};`)() as Both;
const line = (amount: number, tax_rate: string | null = 'A') => ({ amount, tax_rate });
const rate = (percentage: number) => new Map([['A', percentage]]);

describe.each<[string, Both]>([['the text', read(DECIMALS_OF)], ['the functions', { ...counting, ...functions } as unknown as Both]])('%s', (_, { divided, shared, amountOnBill, priceInUnit, taxOf, sumOf, dueOn, refuseDecimals }) => {
  describe('Amounts on a bill', () => {
    it('EX-03-07: tax is worked out for each rate, on the sum of its lines', () => {
      const lines = [line(0.99), line(0.99), line(0.99), line(10, 'B')];
      const { rows, ofLines } = taxOf(lines, new Map([['A', 7.25], ['B', 20]]), 'USD');
      expect(rows).toEqual([{ tax_rate: 'A', percentage: 7.25, taxed: 2.97, tax: 0.22 }, { tax_rate: 'B', percentage: 20, taxed: 10, tax: 2 }]);
      const net = sumOf(lines.map(({ amount }) => amount), 'USD');
      expect([net, sumOf([net, ...rows.map(({ tax }) => tax)], 'USD')]).toEqual([12.97, 15.19]);
      // 0.22 over three equal amounts: 0.0733, then 0.15 over two, then what is left.
      expect(ofLines).toEqual([0.07, 0.08, 0.07, 2]);
    });

    it('EX-03-08: the discount comes off before the amount is rounded', () => {
      const amount = amountOnBill({ quantity: 3, price: 33.335, discount: 10 }, 'USD')!;
      expect(amount).toBe(90);
      expect(taxOf([line(amount)], rate(20), 'USD').rows).toEqual([{ tax_rate: 'A', percentage: 20, taxed: 90, tax: 18 }]);
      expect(sumOf([90, 18], 'USD')).toBe(108);
    });

    it('EX-03-09: yen have no decimals', () => {
      const amount = amountOnBill({ quantity: 3, price: 333.5 }, 'JPY')!;
      const [{ tax }] = taxOf([line(amount)], rate(10), 'JPY').rows;
      expect([amount, tax, sumOf([amount, tax], 'JPY')]).toEqual([1001, 100, 1101]);
    });

    it('EX-03-11: due after 30 days, and 10 days from the end of the month', () => {
      const bills = ['2026-01-31', '2026-01-15'];
      expect(bills.map((day) => dueOn(day, { days: 30, from_end_of_month: false }))).toEqual(['2026-03-02', '2026-02-14']);
      expect(bills.map((day) => dueOn(day, { days: 10, from_end_of_month: true }))).toEqual(['2026-02-10', '2026-02-10']);
      expect([dueOn('2026-12-31T00:00:00.000Z'), dueOn('2024-02-01', { days: 0, from_end_of_month: true })]).toEqual(['2026-12-31', '2024-02-29']);
    });

    it('EX-03-14: hours of a service like pieces', () => {
      const amounts = [amountOnBill({ quantity: 2, price: 180 }, 'USD'), amountOnBill({ quantity: 3.5, price: 40 }, 'USD')];
      expect([...amounts, sumOf(amounts, 'USD')]).toEqual([360, 140, 500]);
    });

    it('half goes away from zero, also below it', () => {
      expect([[5n, 2n], [-5n, 2n], [5n, -2n], [-5n, -2n], [4n, 3n], [-4n, 3n], [0n, 3n]].map(([product, by]) => divided(product, by))).toEqual([3n, -3n, -3n, 3n, 1n, -1n, 0n]);
      expect([amountOnBill({ quantity: 1, price: 1.005 }, 'USD'), amountOnBill({ quantity: -1, price: 1.005 }, 'USD')]).toEqual([1.01, -1.01]);
    });

    it('has none without a price, and leaves to the platform what is no quantity or price', () => {
      expect([amountOnBill({ quantity: 1, price: null }, 'USD'), amountOnBill({ quantity: 1.000001, price: 1 }, 'USD'), amountOnBill({ quantity: Number.NaN, price: 1 }, 'USD')]).toEqual([null, null, null]);
      expect(amountOnBill({ quantity: 1, price: 0 }, 'USD')).toBe(0);
    });

    it('a price for the box of 200 is 200 times that for the piece, and a third is rounded to 5 decimals', () => {
      expect([priceInUnit(0.05, 1, 200), priceInUnit(10, 200, 1), priceInUnit(10, 3, 1), priceInUnit(20, 3, 1)]).toEqual([10, 0.05, 3.33333, 6.66667]);
    });
  });

  describe('Sharing an amount', () => {
    it('gives the last part what rounding left, and nothing to a quantity of zero', () => {
      expect(shared(1000n, [1n, 1n, 1n])).toEqual([333n, 334n, 333n]);
      expect(shared(1000n, [1n, 0n, 2n, 0n])).toEqual([333n, 0n, 667n, 0n]);
      expect(shared(-1000n, [1n, 1n, 1n])).toEqual([-333n, -334n, -333n]);
      expect([shared(1000n, [0n, 0n]), shared(1000n, []), shared(0n, [2n, 3n])]).toEqual([[0n, 0n], [], [0n, 0n]]);
    });

    it('always adds up, whatever the quantities', () => {
      let seed = 7;
      const next = (below: number) => (seed = (seed * 48271) % 2147483647) % below;
      for (let round = 0; round < 500; round++) {
        const quantities = Array.from({ length: 1 + next(12) }, () => BigInt(next(4) ? next(1_000_000) : 0));
        const amount = BigInt(next(1_000_000) - 500_000);
        const total = shared(amount, quantities).reduce((sum, part) => sum + part, 0n);
        expect(total).toBe(quantities.some((quantity) => quantity) ? amount : 0n);
      }
    });
  });

  describe('The tax of a single line', () => {
    it('lines below zero share the tax on their own sum, and the lines above share the rest', () => {
      // 10 percent of 9.95 is 1.00 (0.995). Of the deductions of 0.15 and 0.10 it is 0.03 (0.025), so the goods share 1.03.
      const { rows, ofLines } = taxOf([line(5.1), line(-0.15), line(5.1), line(-0.1)], rate(10), 'USD');
      expect(rows).toEqual([{ tax_rate: 'A', percentage: 10, taxed: 9.95, tax: 1 }]);
      expect(ofLines).toEqual([0.52, -0.02, 0.51, -0.01]);
    });

    it('what they cancel out has no tax together, and each line its own', () => {
      expect(taxOf([line(100), line(-100)], rate(20), 'USD')).toEqual({ rows: [{ tax_rate: 'A', percentage: 20, taxed: 0, tax: 0 }], ofLines: [20, -20] });
    });

    it('only lines below zero share all of it', () => {
      expect(taxOf([line(-1), line(-2)], rate(20), 'USD').ofLines).toEqual([-0.2, -0.4]);
    });

    it('a line without a rate has none, and a rate of 0 percent is on the bill', () => {
      expect(taxOf([line(100, null), line(50)], rate(0), 'USD')).toEqual({ rows: [{ tax_rate: 'A', percentage: 0, taxed: 50, tax: 0 }], ofLines: [0, 0] });
      expect(taxOf([], rate(0), 'USD')).toEqual({ rows: [], ofLines: [] });
    });

    it('what was typed over to match the paper is shared like what was worked out', () => {
      const { rows, ofLines } = taxOf([line(1), line(1), line(1)], rate(7.25), 'USD', new Map([['A', 0.23]]));
      expect(rows).toEqual([{ tax_rate: 'A', percentage: 7.25, taxed: 3, tax: 0.23 }]);
      expect(ofLines).toEqual([0.08, 0.08, 0.07]);
    });
  });

  it('an amount that a person types has no more decimals than its currency', () => {
    for (const [amount, currency] of [[1.25, 'USD'], ['1.25', 'USD'], [-3, 'JPY'], [1.234, 'KWD'], [null, 'JPY'], [undefined, 'USD']] as const) expect(() => refuseDecimals(amount, currency)).not.toThrow();
    const refusal = (amount: unknown, currency: string) => { try { refuseDecimals(amount, currency); } catch (thrown) { return thrown; } };
    expect(refusal(1.234, 'USD')).toEqual({ code: 'AMOUNT_DECIMALS', params: { amount: '1.234', currency: 'USD', decimals: '2' } });
    expect(refusal(1.5, 'JPY')).toEqual({ code: 'AMOUNT_DECIMALS', reason: 'none', params: { amount: '1.5', currency: 'JPY', decimals: '0' } });
  });
});

it('the text goes behind that of the prices as well', () => {
  expect(read(PRICING).amountOnBill({ quantity: 3, price: 333.5 }, 'KWD')).toBe(1000.5);
});
