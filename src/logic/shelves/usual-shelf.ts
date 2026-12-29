import type { HookContext } from '@objectstack/spec/data';
import { checkShelves } from './shelves.js';

/** Rule 386 of docs/stages/07/design.md: a usual shelf is a lowest and active one of its warehouse when it is chosen. One that is none any more later counts as none. A service lies nowhere (rule 50). */
export const usualShelfSaved = async (ctx: HookContext<'erp_usual_shelf', 'beforeInsert' | 'beforeUpdate'>): Promise<void> => {
  const { item: id, warehouse, shelf } = { ...ctx.previous, ...ctx.input };
  const item = id && (await ctx.api.object('erp_item').findOne({ where: { id }, fields: ['id', 'code', 'kind'] }));
  if (item && item.kind === 'service') throw { code: 'SERVICE_NOT_IN_STOCK', params: { item: item.code } };
  await checkShelves(ctx, [{ line_number: null, shelf, warehouse, comesIn: true }]);
};
