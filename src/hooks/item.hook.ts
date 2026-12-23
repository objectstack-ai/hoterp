import { defineHook } from '@objectstack/spec/data';
import { NOT_BUILT_YET, refusals } from '../posting/refusals.js';

/**
 * Rule 4: once an item has a ledger row, its base unit, decimals and batch tracking stay. And a barcode has one answer, across
 * items and their other units.
 *
 * Not built yet: it refuses to change the three fields on any item, and does not look for the barcode elsewhere.
 */
export const KeepItemThatMoved = defineHook({
  name: 'erp_item_that_moved',
  label: 'An item that has moved keeps its base unit, decimals and batches',
  object: 'erp_item',
  events: ['beforeInsert', 'beforeUpdate'],
  refusals: refusals('NOT_BUILT_YET', 'ITEM_HAS_MOVED', 'BARCODE_TAKEN'),
  body: {
    language: 'js',
    source: `
      const changed = (field) => ctx.input[field] !== undefined && ctx.input[field] !== ctx.previous[field];
      if (ctx.previous && ['base_unit', 'decimals', 'batch_tracked'].some(changed)) ${NOT_BUILT_YET}
    `,
    capabilities: ['api.read'],
    timeoutMs: 5_000,
  },
});
