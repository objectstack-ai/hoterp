import type { HookContext } from '@objectstack/spec/data';

/**
 * Gives a reorder level the code of its item, to sort by, and its base unit, so that its quantities are shown with it. A service has none (rule 50). When a level is moved to another item or
 * warehouse, what the last check found is no longer about it and is emptied; the next check may then send a notice.
 * The hourly check changes neither item nor warehouse, so its writes do not start this.
 */
export const reorderLevelSaved = async (ctx: HookContext<'erp_reorder_level', 'beforeInsert' | 'beforeUpdate'>) => {
  const id = ctx.input.item ?? ctx.previous?.item;
  if (typeof id !== 'string') return; // the platform asks for an item
  const item = await ctx.api.object('erp_item').findOne({ where: { id }, fields: ['id', 'code', 'base_unit', 'kind'] });
  if (item?.kind === 'service') throw { code: 'SERVICE_NOT_IN_STOCK', params: { item: item.code } };
  if (item) Object.assign(ctx.input, { item_code: item.code, unit: item.base_unit }); // the platform refuses a level of an item that does not exist
  Object.assign(ctx.input, { is_low: false, low_since: null, usable_quantity: null, held_quantity: null, projected_quantity: null, suggested_quantity: null, checked_at: null });
};
