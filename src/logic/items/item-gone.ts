import type { Ctx } from '../context.js';

/**
 * Rule 25a of docs/stages/01/design.md for a line that comes back from the recycle bin: its item, or a refusal (ITEM_MISSING) when that has been deleted meanwhile. Whoever enters a line with an item that is not there is refused by the
 * platform, and a restore is not: it would leave a line that names nothing.
 *
 * PLATFORM-GAP objectstack-ai/objectstack#47070: a restore looks at no link but that to the document. A document whose customer, supplier or warehouse is deleted by now still comes back. When the platform refuses both, this goes.
 */
export const itemStillThere = async (ctx: Pick<Ctx, 'api'>, id: string | null | undefined, line_number: unknown) => {
  if (!id) return null;
  const item = await ctx.api.object('erp_item').findOne({ where: { id } });
  if (!item) throw { code: 'ITEM_MISSING', reason: 'deleted', params: { line: String(line_number) } };
  return item;
};
