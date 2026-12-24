import type { PURCHASE_ORDER } from './drafts.js';

/**
 * What the supplier calls the item of a purchase order line, which is printed on the order. The line keeps it, so that the paper says the same as long as the
 * order is not confirmed again. Source texts for the line hook, and for the actions whose lines pass it by. ⛔ Never copy them by hand.
 */
export interface SupplierCodes {
  /** By the id of the item. Without an entry, or null: the supplier has no code of its own for it. */
  supplierCodes(supplier: string, items: string[]): Promise<Map<string, string | null>>;
}
export const SUPPLIER_CODES = `
const supplierCodes = async (supplier, items) => {
  const codes = new Map();
  const wanted = supplier ? [...new Set(items)] : [];
  for (let i = 0; i < wanted.length; i += 100)
    for (const { item, supplier_code } of await ctx.api.object('erp_supplier_item').find({ where: { supplier, item: { $in: wanted.slice(i, i + 100) } }, limit: 100 }))
      codes.set(item, supplier_code || null);
  return codes;
};
`;

/** For the line hook, after `itemOfLine`: a new line, and one that gets another item, takes the code of today. Confirm takes it again for all lines. */
export const supplierCodeOnLine = ({ object, field }: typeof PURCHASE_ORDER) => `
      if (item && (!before || line.item !== before.item)) {
        const order = await ctx.api.object('${object}').findOne({ where: { id: line.${field} } });
        ctx.input.supplier_code = (await supplierCodes(order?.supplier, [item.id])).get(item.id) ?? null;
      }
`;
