/**
 * What the dialogs of quality ask for: a quantity above zero with no more decimals than the item (docs/stages/06-quality/design.md, *Words used here*), and pictures. The source
 * texts go behind the posting routine, which has `whole`. ⛔ Never copy them by hand.
 */
export interface Asked {
  /** Answers the quantity as a whole number (`whole` of quantities.ts), or throws QUANTITY_NOT_POSSIBLE. `item` is its record. With `zero` it may be zero: what is rejected. */
  quantityAsked(quantity: unknown, item: { code: string; decimals: number }, may?: { zero?: boolean }): number;
}
export interface PicturesAsked {
  /** Answers the ids of the pictures in their order, or throws PICTURE_NOT_FOUND. A body is not checked for the files that its parameters name: each has to be one the caller uploaded. */
  picturesAsked(pictures: unknown): Promise<string[]>;
}

export const ASKED = `
const quantityAsked = (quantity, item, { zero = false } = {}) => {
  const [asked, decimals] = [Number(quantity), Number(item.decimals)];
  if (!Number.isFinite(asked) || asked < 0 || (asked === 0 && !zero)) throw { code: 'QUANTITY_NOT_POSSIBLE', ...(zero ? { reason: 'below_zero' } : {}) };
  // A sixth decimal would be gone in a whole number, so it is compared with what was typed.
  if (fromWhole(whole(asked)) !== asked || whole(asked) % 10 ** (5 - decimals) !== 0)
    throw { code: 'QUANTITY_NOT_POSSIBLE', reason: decimals ? 'decimals' : 'whole', params: { quantity: String(quantity), item: item.code, decimals: String(decimals) } };
  return whole(asked);
};
`;

export const PICTURES_ASKED = `
const picturesAsked = async (pictures) => {
  const ids = [pictures ?? []].flat();
  const files = ids.length ? await ctx.api.object('sys_file').find({ where: { id: { $in: ids } }, fields: ['id', 'owner_id'], limit: ids.length }) : [];
  if (ids.some((id) => !files.some((file) => file.id === id && file.owner_id === ctx.user.id))) throw { code: 'PICTURE_NOT_FOUND' };
  return ids;
};
`;
