import { defineHook } from '@objectstack/spec/data';
import { NOT_BUILT_YET, refusals } from '../posting/refusals.js';

/**
 * Rule 8: a line's change writes to its movement, on condition that the movement is still a draft, in one transaction with
 * the line. So the movement and the ledger never differ when a line is changed while someone posts.
 * It also fills the line in. A barcode is looked up among the items and then their other units, sets item and unit, and is emptied. A
 * line without a unit is in the item's base unit. A line with neither item nor barcode is refused here, because the platform would
 * complain about the missing unit first, in words for a developer. Only a receipt has a unit cost.
 * Base units per unit and base quantity are computed here as the line is saved, so that posting writes only the lines where they
 * have changed since; posting's own write skips this hook by its `condition`.
 * How this was measured, and the body that held: docs/stages/01/trials.md.
 *
 * Not built yet: it refuses a barcode, which would leave the line without an item, and lets every other line through.
 */
export const KeepMovementLineWithDraft = defineHook({
  name: 'erp_movement_line_of_draft',
  label: 'A line changes only while its movement is a draft',
  object: 'erp_stock_movement_line',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  refusals: refusals('NOT_BUILT_YET', 'JUST_POSTED', 'ITEM_MISSING', 'BARCODE_UNKNOWN', 'COST_NOT_ON_RECEIPT'),
  body: {
    language: 'js',
    source: `if (ctx.input && ctx.input.barcode) ${NOT_BUILT_YET}`,
    capabilities: ['api.read', 'api.write'],
    timeoutMs: 5_000,
  },
});
