import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { countLineSaved } from '../logic/stock/count-as-saved.js';
import { refusals } from '../posting/refusals.js';

/**
 * Rules 8, 19 and 20. A line's change writes to its count, on condition that the count is still a draft, in one transaction with the
 * line, so that a count and the ledger never differ when a line is changed while someone posts.
 *
 * - The line is numbered as a movement line is: a new line gets the number after the count's `last_line_number`.
 * - A line stays on its count. On another one its quantity would count for another warehouse or another time.
 * - The moment of counting is when the quantity is first saved. A corrected quantity keeps the moment, and so does a corrected item or
 *   batch; an emptied quantity loses it, and the next one takes a new moment.
 * - What the system held, once Work Out Differences has written it, belongs to that moment and that item and batch, and goes with them.
 *   It may have been written while this change waited for the count, after the platform read `previous`, so the line is read again.
 * - The shelf is one of those that are counted, and a counted line stays on its own.
 * - A barcode is looked up without the spaces around it, among the items and then their other units, sets the item, and is emptied. The
 *   line stays in the base unit. As on a movement line, a barcode of another item than the one that is entered with it is refused.
 * - A service is refused, because it is never in stock (rule 50).
 * - An item and batch is on a count once. The write to the count makes two people who add the same one wait for each other.
 *
 * Load Stock, Post and Work Out Differences write lines without this hook, which saves a sandbox of 30 ms for each: they set what its
 * `condition` looks for, the line's number and what the system held. A person cannot: both are read-only, and the platform takes them out of what a person
 * writes before it evaluates the condition.
 */
export const KeepCountingMoment = defineHook({
  name: 'erp_counting_moment',
  label: 'The moment of counting is when the quantity is first saved',
  object: 'erp_stock_count_line',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: P`previous == null ? (record.line_number == null || (record.counted_quantity != null && record.counted_on == null)) : record.system_quantity == previous.system_quantity`,
  runAs: 'system', // the status of the count is read-only for a person
  refusals: refusals('JUST_POSTED', 'LINE_STAYS', 'DOCUMENT_BUSY', 'LINE_WITHOUT_DOCUMENT', 'ITEM_MISSING', 'BARCODE_UNKNOWN', 'BARCODE_CONTRADICTS', 'ITEM_ALREADY_COUNTED', 'SERVICE_NOT_IN_STOCK', 'SHELF_ON_LINE', 'SHELF_NOT_POSSIBLE'),
  handler: countLineSaved,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 30_000,
});
