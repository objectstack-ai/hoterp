import type { Ctx } from '../context.js';
import { many } from '../pages.js';
import { inParts, rowsBy } from '../costs/reading.js';

/**
 * Keeps which items were converted into which others, for the costing job: *How the job finds such orders* of rule 131 of docs/stages/04/design.md. ⛔ Before the posting, and not in its transaction: two that write the same pair
 * at once would otherwise refuse each other. A pair of a conversion that is not posted after all does no harm, because it only says where to look.
 */
export const keepConverted = async (ctx: Ctx, out: string[], came: string[], organization_id: string | null | undefined) => {
  const Pairs = ctx.api.object('erp_item_made_from');
  const [items, products] = [[...new Set(out)], [...new Set(came)]];
  const missing = async () => {
    const there = new Set((await rowsBy(ctx, 'erp_item_made_from', 'product', products, ['item', 'product'], { item: { $in: items } })).map(({ item, product }) => `${item} ${product}`));
    return items.flatMap((item) => products.filter((product) => !there.has(`${item} ${product}`)).map((product) => ({ item, product, converted: true, ...(organization_id && { organization_id }) })));
  };
  // ⛔ Not one by one: fifty items into fifty others are 2,500 pairs.
  const add = async () => { for (const some of inParts(await missing(), 500)) await Pairs.insert(some); };
  for (let left = 5; ; left--) {
    const again = await add().then(() => false, (error: any) => { if (error?.code !== 'DUPLICATE_RECORD' || !left) throw error; return true; });
    if (!again) break; // else somebody else has added some of them meanwhile
  }
  // Those that a work order had made before.
  await Pairs.update({ converted: true }, many({ item: { $in: items }, product: { $in: products }, converted: { $ne: true } }));
};
