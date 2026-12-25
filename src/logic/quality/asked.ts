import type { Ctx } from '../context.js';
import { fromWhole, whole } from '../quantities.js';

/**
 * What the dialogs of quality ask for: a quantity above zero with no more decimals than the item (docs/stages/06-quality/design.md, *Words used here*), and pictures.
 */

/** Answers the quantity as a whole number (`whole` of quantities.ts), or throws QUANTITY_NOT_POSSIBLE. `item` is its record. With `zero` it may be zero: what is rejected. */
export const quantityAsked = (quantity: unknown, item: { code: string; decimals: unknown }, { zero = false }: { zero?: boolean } = {}): number => {
  const [asked, decimals] = [Number(quantity), Number(item.decimals)];
  if (!Number.isFinite(asked) || asked < 0 || (asked === 0 && !zero)) throw { code: 'QUANTITY_NOT_POSSIBLE', ...(zero ? { reason: 'below_zero' } : {}) };
  // A sixth decimal would be gone in a whole number, so it is compared with what was typed.
  if (fromWhole(whole(asked)) !== asked || whole(asked) % 10 ** (5 - decimals) !== 0)
    throw { code: 'QUANTITY_NOT_POSSIBLE', reason: decimals ? 'decimals' : 'whole', params: { quantity: String(quantity), item: item.code, decimals: String(decimals) } };
  return whole(asked);
};

/** Answers the ids of the pictures in their order, or throws PICTURE_NOT_FOUND. A body is not checked for the files that its parameters name: each has to be one the caller uploaded. */
export const picturesAsked = async (ctx: Ctx, pictures: unknown): Promise<string[]> => {
  const ids = [pictures ?? []].flat() as string[];
  const files = ids.length ? await ctx.api.object('sys_file').find({ where: { id: { $in: ids } }, fields: ['id', 'owner_id'], limit: ids.length }) : [];
  if (ids.some((id) => !files.some((file) => file.id === id && file.owner_id === ctx.user!.id))) throw { code: 'PICTURE_NOT_FOUND' };
  return ids;
};
