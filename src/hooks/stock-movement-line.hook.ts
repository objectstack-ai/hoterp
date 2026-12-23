import { defineHook } from '@objectstack/spec/data';
import { refusals } from '../posting/refusals.js';

/**
 * Rule 8: a line's change writes to its movement, on condition that the movement is still a draft, in one transaction with
 * the line. So the movement and the ledger never differ when a line is changed while someone posts.
 * A line without a unit is in the item's base unit. Base units per unit and base quantity are computed here as the line is saved, so
 * that posting writes only the lines where they have changed since; posting's own write skips this hook by its `condition`.
 * How this was measured, and the body that held: docs/stages/01/trials.md.
 *
 * Not built yet: it lets every line through.
 */
export const KeepMovementLineWithDraft = defineHook({
  name: 'erp_movement_line_of_draft',
  label: 'A line changes only while its movement is a draft',
  object: 'erp_stock_movement_line',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  refusals: refusals('JUST_POSTED'),
  body: { language: 'js', source: 'return;', capabilities: ['api.read', 'api.write'], timeoutMs: 5_000 },
});
