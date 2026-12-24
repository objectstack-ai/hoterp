import { defineHook } from '@objectstack/spec/data';
import { refusals } from '../posting/refusals.js';

/**
 * Only an item that is kept in batches has batches. The form offers no other item, but an import and the API could name one, and the
 * mistake in the list would go unnoticed. The item of a batch never changes, so this looks at new batches only; an
 * item that has batches stays kept in batches (item.hook.ts).
 */
export const KeepBatchWithItsItem = defineHook({
  name: 'erp_batch_item',
  label: 'A batch belongs to an item that is kept in batches',
  object: 'erp_batch',
  events: ['beforeInsert'],
  refusals: refusals('ITEM_WITHOUT_BATCHES'),
  body: {
    language: 'js',
    source: `
      if (typeof ctx.input.item !== 'string') return; // the platform asks for an item
      const item = await ctx.api.object('erp_item').findOne({ where: { id: ctx.input.item }, fields: ['id', 'code', 'batch_tracked'] });
      // The platform refuses a batch of an item that does not exist.
      if (item && !item.batch_tracked) throw { code: 'ITEM_WITHOUT_BATCHES', params: { item: item.code } };
    `,
    capabilities: ['api.read'],
    timeoutMs: 5_000,
  },
});
