import type { HookContext } from '@objectstack/spec/data';
import { asEntered, isBackAlone } from '../context.js';
import { checkShelves } from './shelves.js';

/** Rule 386 of docs/stages/07/design.md: a usual shelf is a lowest and active one of its warehouse when it is chosen. One that is none any more later counts as none. A service lies nowhere (rule 50). */
export const usualShelfSaved = async (ctx: HookContext<'erp_usual_shelf', 'beforeInsert' | 'beforeUpdate'>): Promise<void> => {
  const { item: id, warehouse, shelf } = { ...ctx.previous, ...ctx.input };
  const item = id && (await ctx.api.object('erp_item').findOne({ where: { id }, fields: ['id', 'code', 'kind'] }));
  if (item && item.kind === 'service') throw { code: 'SERVICE_NOT_IN_STOCK', params: { item: item.code } };
  await checkShelves(ctx, [{ line_number: null, shelf, warehouse, comesIn: true }]);
};

/** Rule 25a of docs/stages/01/design.md. With its item, warehouse or shelf it comes back as it is: one that is none any more counts as none. */
export const usualShelfRefused = async (ctx: HookContext<'erp_usual_shelf', 'beforeRestore'>): Promise<void> => {
  if (isBackAlone(ctx as { dispatch?: { mode: string } })) await usualShelfSaved(asEntered(ctx as never));
};
