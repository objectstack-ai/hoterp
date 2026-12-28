import { rowsOf, type Ctx, type Row } from '../context.js';
import { dayText } from '../days.js';
import { baseUnitsOf } from '../orders/line-quantity.js';
import { askedQuantity, fromWhole, whole } from '../quantities.js';
import { compare, inChunks } from '../records.js';

/**
 * Which blanket order line an order line is taken from, and its price: rules 324 and 327 of docs/stages/07/design.md. The hooks of orders and their lines, Copy, Order and Call Off all ask here. Nothing is
 * held: how much is left is checked by Confirm (taken.ts).
 */
export type OrderObject = 'erp_sales_order' | 'erp_purchase_order';
/** Whose order it is, in what currency and of what day. */
export type BlanketFor = { customer?: string | null; supplier?: string | null; currency: string | null; order_date: string };

/** What an order line asks for, in ten decimals: `askedQuantity`. */
interface Wanted {
  item: string;
  asks: bigint;
}

export const blanketOf = (object: OrderObject) => (object === 'erp_sales_order' ? 'blanket_sales_order' : 'blanket_purchase_order');
export const partyOf = (object: OrderObject) => (object === 'erp_sales_order' ? 'customer' : 'supplier');

/**
 * The blanket order line for each of these lines of one order, in their order, or null. Of several that have something left, the one that ends first, then the one with the lower number. What one line
 * asks for is not left for the next. `asked` is what other lines of the order ask for already whose link was never confirmed, by the id of the blanket order line, and grows with what is found.
 */
export const findBlanketLines = async (ctx: Ctx, object: OrderObject, order: BlanketFor, lines: Wanted[], asked = new Map<string, bigint>()): Promise<(Row | null)[]> => {
  const party = partyOf(object);
  const day = dayText(order.order_date);
  const byItem = new Map<string, Row[]>();
  for (const some of inChunks([...new Set(lines.map(({ item }) => item))], 100)) {
    const found = await rowsOf(ctx, `erp_${blanketOf(object)}_line`).find({
      where: { item: { $in: some }, [party]: order[party], currency: order.currency, document_status: 'confirmed', valid_from: { $lte: day }, valid_through: { $gte: day }, left_quantity: { $gt: 0 } }, limit: 5000,
    });
    for (const line of found) byItem.set(line.item, [...(byItem.get(line.item) ?? []), line]);
  }
  // Its text to search by begins with the number of its blanket order.
  for (const found of byItem.values()) found.sort((a, b) => compare(dayText(a.valid_through), dayText(b.valid_through)) || compare(String(a.search_text), String(b.search_text)));
  return lines.map(({ item, asks }) => {
    const found = (byItem.get(item) ?? []).find((line) => BigInt(whole(line.left_quantity)) * 100000n > (asked.get(line.id) ?? 0n)) ?? null;
    if (found) asked.set(found.id, (asked.get(found.id) ?? 0n) + asks);
    return found;
  });
};

/** What an order line asks of a blanket order as long as its link was not confirmed, in ten decimals. A line that was confirmed keeps what its unit held then. */
export const asksOf = (line: Parameters<typeof baseUnitsOf>[0], item: Parameters<typeof askedQuantity>[1] & { id: string }, units?: Map<string, { base_units_per_unit: number }>): bigint => {
  const each = baseUnitsOf(line, item, units?.get(item.id + '|' + line.unit));
  return askedQuantity(line, item, each === undefined ? undefined : { base_units_per_unit: each });
};

/** Rule 327: the agreed price for one of a unit that holds `base_units_per_unit`, rounded once, half away from zero, to five decimals. */
export const agreedPrice = (from: { price?: number | null; base_units_per_unit?: number | null }, base_units_per_unit: number): number | null => {
  if (from.price == null || !from.base_units_per_unit) return null;
  const each = BigInt(whole(from.base_units_per_unit));
  return fromWhole(Number((BigInt(whole(from.price)) * BigInt(whole(base_units_per_unit)) + each / 2n) / each));
};
