import { describe, expect, it } from 'vitest';
import { progressOf, takeOrders, type OrderLine } from '../../src/logic/goods/orders';
import { baseUnitsOf, orderLineQuantity } from '../../src/logic/orders/line-quantity';
import { UNIT_CHANGED } from '../../src/posting/drafts';

/** The shared functions of stage 2 by themselves, without the platform around them. */

describe('How far an order is delivered', () => {
  const line = (ordered_quantity: number, delivered_quantity: number, to_replace_quantity = 0) => ({ ordered_quantity, delivered_quantity, to_replace_quantity }) as OrderLine;

  it.each([
    ['nothing', [line(5, 0), line(2, 0)]],
    ['nothing', [line(5, 5, 5)]], // all of it came back and is to be sent again
    ['partly', [line(5, 5), line(2, 0)]],
    ['partly', [line(5, 1)]],
    ['partly', [line(5, 5, 0.00001)]],
    ['all', [line(5, 5), line(2, 3), line(0, 0)]],
    ['all', [line(0.3, 0.1 + 0.2)]],
  ])('%s: %j', (progress, lines) => {
    expect(progressOf(lines)).toBe(progress);
  });
});

describe('Orders that are taken', () => {
  it('are answered as they are once they are held, not as they were read before', async () => {
    const row = { id: '1', status: 'confirmed', order_number: 'SO-000001', reserve_stock: 'when_confirmed' };
    const object = () => ({
      findOne: async () => ({ ...row }),
      // While this write waited, Release went through.
      update: async () => (Object.assign(row, { reserve_stock: 'by_hand' }), 1),
    });
    const taken = await takeOrders({ api: { object } } as never, [{ object: 'erp_sales_order', ids: ['1'], states: ['confirmed'] }]);
    expect(taken.get('1')).toMatchObject({ ready: true, reserve_stock: 'by_hand' });
  });
});

describe("The base quantity of an order's line", () => {
  const item = { code: 'SCREW', base_unit: 'H87', decimals: 0 };
  const box = { base_units_per_unit: 250 };
  const lineOf = (line: object) => ({ line_number: 1, ...line }) as Parameters<typeof orderLineQuantity>[0];
  const of = (line: object, unit?: typeof box) => orderLineQuantity(lineOf(line), item, unit);

  it('follows what the unit holds until the line is confirmed, and then keeps it', () => {
    expect(of({ quantity: 3, unit: 'XBX' }, box)).toEqual({ base_units_per_unit: 250, base_quantity: 750 });
    const kept = { quantity: 3, unit: 'XBX', confirmed: true, base_units_per_unit: 200 };
    expect(of(kept, box)).toEqual({ base_units_per_unit: 200, base_quantity: 600 });
    expect(of(kept)).toEqual({ base_units_per_unit: 200, base_quantity: 600 }); // the item has lost the unit since
    expect(of({ ...kept, unit_changed: true }, box)).toEqual({ base_units_per_unit: 250, base_quantity: 750 });
    expect(baseUnitsOf(lineOf({ unit: 'H87', confirmed: true, base_units_per_unit: 200 }), item)).toBe(1);
    expect(baseUnitsOf(lineOf({ unit: 'XBG' }), item)).toBeUndefined();
  });

  it('is that of the new unit as soon as a confirmed line gets one, for its price', () => {
    const before = { confirmed: true, unit: 'XBX', base_units_per_unit: 200 };
    const ctx = { event: 'beforeUpdate', input: {} };
    const line = { ...before, unit: 'XBG' };
    new Function('ctx', 'before', 'line', UNIT_CHANGED)(ctx, before, line);
    expect(ctx.input).toEqual({ unit_changed: true });
    expect(baseUnitsOf(lineOf(line), item, { base_units_per_unit: 50 })).toBe(50);
  });

  it('may be zero once the line was confirmed, and only then', () => {
    expect(of({ quantity: 0, unit: 'H87' })).toEqual({ refusal: { code: 'ZERO_ON_NEW_LINE', params: { line: '1', item: 'SCREW' } } });
    expect(of({ quantity: 0, unit: 'H87', confirmed: true })).toEqual({ base_units_per_unit: 1, base_quantity: 0 });
    expect(of({ quantity: 0, unit: 'XBX', confirmed: true, base_units_per_unit: 200 }, box)).toEqual({ base_units_per_unit: 200, base_quantity: 0 });
    expect(of({ quantity: 0, unit: 'XBG', confirmed: true, unit_changed: true })).toMatchObject({ refusal: { code: 'UNIT_NOT_OF_ITEM' } });
  });
});
