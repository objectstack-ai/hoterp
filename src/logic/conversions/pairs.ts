import type { Ctx } from '../context.js';
import { many } from '../pages.js';
import { rowsBy } from '../costs/reading.js';

/**
 * Keeps which items were converted into which others, for the costing job: *How the job finds such orders* of rule 131 of docs/stages/04/design.md. ⛔ Before the posting, and not in its transaction: two that write the same pair
 * at once would otherwise refuse each other. A pair of a conversion that is not posted after all does no harm, because it only says where to look.
 */
export const keepConverted = async (ctx: Ctx, out: string[], came: string[], organization_id: string | null | undefined) => {
  const Pairs = ctx.api.object('erp_item_made_from');
  const pairs = new Map(out.flatMap((item) => came.map((product) => [`${item} ${product}`, { item, product }] as const)));
  for (const { item, product } of await rowsBy(ctx, 'erp_item_made_from', 'product', came, ['item', 'product'], { item: { $in: [...new Set(out)] } })) pairs.delete(`${item} ${product}`);
  for (const pair of pairs.values()) await Pairs.insert({ ...pair, converted: true, ...(organization_id && { organization_id }) }).catch((error: any) => { if (error?.code !== 'DUPLICATE_RECORD') throw error; });
  // Those that a work order had made before.
  await Pairs.update({ converted: true }, many({ item: { $in: [...new Set(out)] }, product: { $in: [...new Set(came)] }, converted: { $ne: true } }));
};
