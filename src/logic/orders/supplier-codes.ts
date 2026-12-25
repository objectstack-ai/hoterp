import type { Ctx } from '../context.js';

/**
 * What the supplier calls the item of a purchase order line, which is printed on the order. The line keeps it, so that the paper says the same as long as the
 * order is not confirmed again. For the line hook, and for the actions whose lines pass it by.
 *
 * The same as the text `SUPPLIER_CODES` of src/posting/supplier-codes.ts, which the bodies that are still texts need. test/shared-code.test.ts holds the two together.
 */

/** By the id of the item. Without an entry, or null: the supplier has no code of its own for it. */
export const supplierCodes = async (ctx: Ctx, supplier: string | null | undefined, items: string[]): Promise<Map<string, string | null>> => {
  const codes = new Map<string, string | null>();
  const wanted = supplier ? [...new Set(items)] : [];
  for (let i = 0; i < wanted.length; i += 100)
    for (const { item, supplier_code } of await ctx.api.object('erp_supplier_item').find({ where: { supplier, item: { $in: wanted.slice(i, i + 100) } }, limit: 100 }))
      codes.set(item, supplier_code || null);
  return codes;
};
