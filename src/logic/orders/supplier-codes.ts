import type { Ctx, LineHook } from '../context.js';
import type { LineOfDraft } from '../drafts.js';

/**
 * What the supplier calls the item of a purchase order line, which is printed on the order. The line keeps it, so that the paper says the same as long as the
 * order is not confirmed again. For the line hook, and for the actions whose lines pass it by.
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

/** For the line hook, after `itemOfLine`: a new line, and one that gets another item, takes the code of today. Confirm takes it again for all lines. */
export const supplierCodeOnLine = async (ctx: LineHook, { line, before }: Pick<LineOfDraft, 'line' | 'before'>, item: { id: string }) => {
  if (before && line.item === before.item) return;
  const order = await ctx.api.object('erp_purchase_order').findOne({ where: { id: line.purchase_order } });
  ctx.input.supplier_code = (await supplierCodes(ctx, order?.supplier, [item.id])).get(item.id) ?? null;
};
