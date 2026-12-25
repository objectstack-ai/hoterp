import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx } from '../context.js';
import { fromWhole, whole } from '../quantities.js';
import { inChunks } from '../records.js';
import { amountOnBill, priceInUnit } from './amounts.js';

/** The goods lines that a bill can name: those of orders, and *plain lines*, which are lines of stock movements that name a customer or supplier. */

/** What of an order line counts for its bills. */
export type Billable = Pick<
  AppRecord<'erp_sales_order_line'>,
  'item' | 'quantity' | 'unit' | 'base_unit' | 'base_units_per_unit' | 'price' | 'discount' | 'tax_rate' | 'unit_changed'
  | 'confirmed_quantity' | 'confirmed_unit' | 'confirmed_price' | 'confirmed_discount' | 'confirmed_tax_rate'
>;

/**
 * The line of an order as it was last confirmed, with that quantity, unit, price, discount and tax rate, and with `holds`, the base units in one of that unit. Another price or unit that was
 * entered since counts from the next Confirm on.
 *
 * A line that was confirmed before HotERP had bills has nothing kept. It is as it says, and `holds` is null when it got another unit since.
 *
 * The same as the text `LAST_CONFIRMED` of src/money/to-bill.ts, which the bodies that are still texts need. test/money/shared-code.test.ts holds the two together.
 */
export const lastConfirmed = <Line extends Billable>(line: Line): Line & { holds: number | null } => {
  const as = line.confirmed_quantity == null ? line : {
    ...line, unit_changed: false,
    quantity: line.confirmed_quantity, unit: line.confirmed_unit, price: line.confirmed_price, discount: line.confirmed_discount, tax_rate: line.confirmed_tax_rate,
  };
  return { ...as, holds: !as.unit || as.unit === as.base_unit ? 1 : as.unit_changed ? null : Number(as.base_units_per_unit) } as Line & { holds: number | null };
};

/** What the units of these lines hold now, by 'item|unit'. Reads nothing when every line is in the base unit of its item. */
export const unitsHold = async (ctx: Ctx, lines: { item: string; unit: string | null; base_unit: string | null }[]) => {
  const holds = new Map<string, number>();
  const items = [...new Set(lines.filter(({ unit, base_unit }) => unit && unit !== base_unit).map(({ item }) => item))];
  for (const some of inChunks(items, 100))
    for (const { item, unit, base_units_per_unit } of await ctx.api.object('erp_item_unit').find({ where: { item: { $in: some } }, fields: ['id', 'item', 'unit', 'base_units_per_unit'], limit: 5000 }))
      holds.set(item + '|' + unit, Number(base_units_per_unit));
  return holds;
};

/**
 * Rule 36: in which unit *Bill* takes this much of a line, a whole number of base units. In that of the line when it comes out exactly and the unit still holds the same, else in the base unit.
 * What the whole line comes to (`all`) is taken as the line says it: rounded to the decimals of the item, that may be no whole number of units any more.
 */
export const asBilled = (
  line: { item: string; unit: string | null; base_unit: string | null; quantity: number | null; holds: number | null }, count: number, all: number, units: Map<string, number>,
): { unit: string | null; quantity: number; holds: number } => {
  const inBaseUnit = { unit: line.base_unit, quantity: fromWhole(count), holds: 1 };
  const each = whole(line.holds ?? 0);
  if (!line.unit || line.unit === line.base_unit || !each || whole(units.get(line.item + '|' + line.unit) ?? 0) !== each) return inBaseUnit;
  if (count === all) return { unit: line.unit, quantity: Number(line.quantity), holds: fromWhole(each) };
  const inUnits = BigInt(count) * 100000n;
  return inUnits % BigInt(each) === 0n ? { unit: line.unit, quantity: fromWhole(Number(inUnits / BigInt(each))), holds: fromWhole(each) } : inBaseUnit;
};

/** What *Bill* asks for this much of a line that was confirmed. Null without a price, or when its unit is not known any more. */
export const amountOfOrdered = (line: Billable & { holds: number | null }, count: number, all: number, units: Map<string, number>, currency: string | null) => {
  if (line.price == null || line.holds == null) return null;
  const { quantity, holds } = asBilled(line, count, all, units);
  return amountOnBill({ quantity, price: priceInUnit(Number(line.price), line.holds, holds), discount: line.discount }, currency);
};
