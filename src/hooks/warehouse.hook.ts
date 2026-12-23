import { defineHook } from '@objectstack/spec/data';
import { NOT_BUILT_YET, refusals } from '../posting/refusals.js';

/**
 * Rule 11: a warehouse that holds stock cannot be made inactive.
 *
 * Not built yet: it refuses to make any warehouse inactive.
 */
export const KeepWarehouseWithStock = defineHook({
  name: 'erp_warehouse_with_stock',
  label: 'A warehouse that holds stock stays active',
  object: 'erp_warehouse',
  events: ['beforeUpdate'],
  refusals: refusals('NOT_BUILT_YET', 'WAREHOUSE_HOLDS_STOCK'),
  body: {
    language: 'js',
    source: `if (ctx.input.active === false && ctx.previous.active !== false) ${NOT_BUILT_YET}`,
    capabilities: ['api.read'],
    timeoutMs: 5_000,
  },
});
