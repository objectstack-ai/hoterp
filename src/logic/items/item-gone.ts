import type { Ctx } from '../context.js';

/**
 * Rule 25a of docs/stages/01/design.md for a line that comes back from the recycle bin and had an item: that item, or a refusal (ITEM_MISSING) when it has been deleted meanwhile. Where the field is required, the platform refuses
 * by itself. Elsewhere, as on a line that may be entered with a barcode in place of its item, it lets the line come back with an empty one.
 */
export const itemStillThere = async (ctx: Pick<Ctx, 'api'>, id: string | null | undefined, line_number: unknown) => {
  const item = id ? await ctx.api.object('erp_item').findOne({ where: { id } }) : null;
  if (!item) throw { code: 'ITEM_MISSING', reason: 'deleted', params: { line: String(line_number) } };
  return item;
};
