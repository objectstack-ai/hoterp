import { defineHook } from '@objectstack/spec/data';
import { batchOfItem } from '../logic/items/batch-item.js';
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
  handler: batchOfItem,
  capabilities: ['api.read'],
  timeoutMs: 5_000,
});
