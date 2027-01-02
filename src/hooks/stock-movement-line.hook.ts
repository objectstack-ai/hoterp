import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { movementLineSaved } from '../logic/stock/movement-line-as-saved.js';
import { refusals } from '../posting/refusals.js';

/**
 * Rule 8: a line's change writes to its movement, on condition that the movement is still a draft, in one transaction with
 * the line. So the movement and the ledger never differ when a line is changed while someone posts.
 * It also numbers the line and fills it in. Nobody else sets a number, so none is there twice, however many people add or import lines
 * at once: a line that joins a movement gets the number after the movement's `last_line_number`, and keeps it. The number of a deleted
 * line is not used again. A barcode is looked up, without spaces around it, among the items and then their other units, sets item and unit, and is emptied. On a
 * line that is new, or whose item or unit changes in the same save, it is refused when it belongs to another item or unit than is named there: in a file nobody
 * would see which of the two was taken. A barcode alone on a saved line is a scan over it, and replaces what the line had. A line
 * without a unit is in the item's base unit. A line without a movement, which has no number, or with neither item nor barcode is refused here, because the platform would complain
 * about the missing unit first, in words for a developer. So is a unit that someone enters and the item does not have: the
 * picker in the grid offers every unit there is, so the message says which the item has.
 * A service is refused, because it is never in stock (rule 50).
 * A unit that the item had and lost stays on the line, and posting refuses it. Only a receipt has a unit cost.
 * Base units per unit and base quantity are computed here as the line is saved, so that posting writes only the lines where they
 * have changed since. They stay empty on a line that posting will refuse. How this was measured: docs/stages/01/trials.md.
 *
 * Two people may change one line at once. What the platform read of it before the wait is then out of date, so the line is read again.
 *
 * An action that inserts lines with a base quantity, or changes one, the date for a machine or the place of the shelf, skips this hook by its `condition`, which saves
 * a sandbox of 30 ms for each line. What it then writes itself: src/posting/posting.ts. A person cannot skip it: these fields are read-only,
 * and the platform takes them out of what a person writes before it evaluates the condition.
 */
export const KeepMovementLineWithDraft = defineHook({
  name: 'erp_movement_line_of_draft',
  label: 'A line changes only while its movement is a draft',
  object: 'erp_stock_movement_line',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: P`previous == null ? record.base_quantity == null : (record.base_units_per_unit == previous.base_units_per_unit && record.base_quantity == previous.base_quantity && record.machine_date == previous.machine_date && record.billed_quantity == previous.billed_quantity && record.to_bill_quantity == previous.to_bill_quantity && record.shelf_place == previous.shelf_place)`,
  runAs: 'system', // the status of the movement is read-only for a person
  refusals: refusals('JUST_POSTED', 'WAITS_FOR_APPROVAL', 'DOCUMENT_BUSY', 'LINE_WITHOUT_DOCUMENT', 'ITEM_MISSING', 'BARCODE_UNKNOWN', 'BARCODE_CONTRADICTS', 'COST_NOT_ON_RECEIPT', 'UNIT_NOT_OF_ITEM', 'SERVICE_NOT_IN_STOCK', 'HELD_LINE_STAYS', 'SHELF_ON_LINE', 'SHELF_NOT_POSSIBLE'),
  handler: movementLineSaved,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 5_000,
});
