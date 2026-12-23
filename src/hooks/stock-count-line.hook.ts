import { defineHook } from '@objectstack/spec/data';
import { NOT_BUILT_YET, refusals } from '../posting/refusals.js';

/**
 * Rules 8 and 20: a count line changes only while its count is a draft, and the moment of counting is when the quantity is
 * first saved. A corrected quantity keeps the moment; an emptied one loses it. A barcode is looked up among the items and then their
 * other units, sets the item, and is emptied. An item and batch is on a count once.
 *
 * Not built yet: it refuses to save a counted quantity, because without its moment the quantity is worth nothing, and a barcode,
 * because the line would have no item.
 */
export const KeepCountingMoment = defineHook({
  name: 'erp_counting_moment',
  label: 'The moment of counting is when the quantity is first saved',
  object: 'erp_stock_count_line',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  refusals: refusals('NOT_BUILT_YET', 'JUST_POSTED', 'ITEM_MISSING', 'BARCODE_UNKNOWN', 'ITEM_ALREADY_COUNTED'),
  body: {
    language: 'js',
    source: `if (ctx.input && (ctx.input.counted_quantity != null || ctx.input.barcode)) ${NOT_BUILT_YET}`,
    capabilities: ['api.read', 'api.write'],
    timeoutMs: 5_000,
  },
});
