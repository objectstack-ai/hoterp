import { CURRENCY_FRACTION_DIGITS } from '@objectstack/spec/data';
import { describe, expect, it } from 'vitest';
import { amountOf, findPrices, totalOf } from '../../../src/logic/orders/pricing';

type PricedOrder = Parameters<typeof findPrices>[2];
type LineToPrice = Parameters<typeof findPrices>[3][number];

/** The functions that Copy and Order use too, by themselves. `rows` are what the price lists hold. */
const pricing = (rows: Record<string, unknown>[] = [], asked: unknown[] = []) => {
  const matches = (row: Record<string, any>, where: Record<string, any>) =>
    Object.entries(where).every(([field, wanted]) =>
      wanted?.$in ? wanted.$in.includes(row[field]) : wanted?.$gt !== undefined ? row[field] > wanted.$gt : wanted?.$lte ? row[field] <= wanted.$lte : row[field] === wanted);
  const object = (name: string) => ({
    find: async ({ where, limit }: any) => {
      asked.push(name);
      return rows.filter((row) => matches(row, where)).sort((a: any, b: any) => (a.id < b.id ? -1 : 1)).slice(0, limit);
    },
  });
  const ctx = { api: { object } } as never;
  return { findPrices: (...given: [Parameters<typeof findPrices>[1], PricedOrder, LineToPrice[]]) => findPrices(ctx, ...given) };
};
const amount = (quantity: number, price: number | null, discount: number | null = 0, currency = 'USD') => amountOf({ quantity, price, discount }, currency);

describe('What a line costs', () => {
  it('EX-02-28 and EX-02-29: computed exactly and rounded once, to the decimals of the currency', () => {
    expect([amount(3, 19.99), amount(1, 1.005), amount(7, 12.345, 2.5)]).toEqual([59.97, 1.01, 84.25]);
    expect(totalOf([59.97, 1.01, 84.25], 'USD')).toBe(145.23);
    expect([amount(3, 33.5, 0, 'JPY'), amount(1.5, 2.3335, 0, 'KWD')]).toEqual([101, 3.5]);
  });

  it('has none without a price, and zero is a price', () => {
    expect([amount(3, null), amount(3, 0), amount(3, 10, 100), amount(0, 10), amount(3, 10, null)]).toEqual([null, 0, 0, 0, 30]);
    expect(totalOf([null, 1.1, 2.2, null], 'USD')).toBe(3.3);
    expect(totalOf([], 'USD')).toBe(0);
  });

  it('knows the decimals of every currency of the platform', () => {
    for (const [currency, decimals] of Object.entries(CURRENCY_FRACTION_DIGITS)) expect([currency, amount(1, 1.23456, 0, currency)]).toEqual([currency, Number((1.23456).toFixed(decimals))]);
  });

  it('leaves to the platform what is no quantity or price', () => {
    expect([amount(-1, 10), amount(Number.NaN, 10), amountOf({ quantity: 'three', price: 10, discount: 0 } as never, 'USD'), amount(1, 10, 101)]).toEqual([null, null, null, null]);
  });
});

describe('Which price a line gets', () => {
  const order: PricedOrder = { customer: 'NORTH', currency: 'USD', order_date: '2026-12-24T00:00:00.000Z' };
  const price = (id: string, values: Record<string, unknown>) => ({ id, item: 'SCREW', unit: 'piece', currency: 'USD', customer_key: '-', valid_from: '2026-12-01', ...values });
  const line = (values: Partial<LineToPrice> = {}): LineToPrice => ({ item: 'SCREW', unit: 'box', base_unit: 'piece', base_units_per_unit: 200, ...values });
  const found = async (rows: Record<string, unknown>[], lines = [line()]) => pricing(rows).findPrices('erp_sales_order', order, lines);

  it("looks for the customer's price for the unit, then for the base unit, then for everybody's in the same order", async () => {
    const rows = [
      price('1', { customer_key: 'NORTH', unit: 'box', price: 1 }),
      price('2', { customer_key: 'NORTH', price: 0.02 }),
      price('3', { unit: 'box', price: 3 }),
      price('4', { price: 0.04 }),
    ];
    expect(await Promise.all([0, 1, 2, 3, 4].map((from) => found(rows.slice(from)).then(([one]) => one)))).toEqual([1, 4, 3, 8, null]);
  });

  it('takes the latest that is valid on the day of the order, also when it is zero', async () => {
    const rows = [price('1', { price: 5, valid_from: '2026-12-24' }), price('2', { price: 9, valid_from: '2026-12-25' }), price('3', { price: 7, valid_from: '2026-11-01' })];
    expect(await found(rows, [line({ unit: 'piece', base_units_per_unit: 1 })])).toEqual([5]);
    expect(await found([...rows, price('4', { customer_key: 'NORTH', price: 0 })], [line()])).toEqual([0]);
  });

  it('takes no price for a base unit when the item has lost the unit', async () => {
    const rows = [price('1', { price: 5 }), price('2', { unit: 'bag', price: 6 })];
    expect(await found(rows, [line({ base_units_per_unit: undefined }), line({ unit: 'bag', base_units_per_unit: undefined })])).toEqual([null, 6]);
  });

  it('answers a whole order in the order of its lines, with one question for 50 items', async () => {
    const asked: unknown[] = [];
    const items = Array.from({ length: 120 }, (_, i) => `I${String(i).padStart(3, '0')}`);
    const rows = items.map((item, i) => price(item, { item, price: i }));
    const lines = [...items].reverse().map((item) => line({ item, unit: 'piece', base_units_per_unit: 1 }));
    expect(await pricing(rows, asked).findPrices('erp_sales_order', order, lines)).toEqual(items.map((_, i) => 119 - i));
    expect(asked).toHaveLength(3);
  });

  it('reads a long history of prices to its end', async () => {
    const rows = Array.from({ length: 2500 }, (_, i) => price(String(i).padStart(5, '0'), { price: i, valid_from: new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10) }));
    const last = rows.filter(({ valid_from }) => valid_from <= '2026-12-24').length - 1;
    expect(await found(rows, [line({ unit: 'piece', base_units_per_unit: 1 })])).toEqual([last]);
  });
});
