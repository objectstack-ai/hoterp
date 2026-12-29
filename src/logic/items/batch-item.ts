import type { HookContext } from '@objectstack/spec/data';
import { asEntered } from '../context.js';

/**
 * Only an item that is kept in batches has batches. The form offers no other item, but an import and the API could name one, and the
 * mistake in the list would go unnoticed. The item of a batch never changes, so this looks at new batches only; an
 * item that has batches stays kept in batches (item-as-saved.ts).
 */
export const batchOfItem = async (ctx: HookContext<'erp_batch', 'beforeInsert'>) => {
  if (typeof ctx.input.item !== 'string') return; // the platform asks for an item
  const item = await ctx.api.object('erp_item').findOne({ where: { id: ctx.input.item }, fields: ['id', 'code', 'batch_tracked'] });
  // The platform refuses a batch of an item that does not exist.
  if (item && !item.batch_tracked) throw { code: 'ITEM_WITHOUT_BATCHES', params: { item: item.code } };
};
/** Rule 25a for one that comes back from the recycle bin. */
export const batchRestored = (ctx: HookContext<'erp_batch', 'beforeRestore'>) => batchOfItem(asEntered(ctx));
