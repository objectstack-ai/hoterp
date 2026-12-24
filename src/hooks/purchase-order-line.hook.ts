import { defineHook } from '@objectstack/spec/data';
import { BASE_UNIT_OF_ITEM, lineOfDraft, orderLineWrittenByHand, PURCHASE_ORDER, SALES_ORDER_LINE_NAMED, UNIT_CHANGED } from '../posting/drafts.js';
import { refusals } from '../posting/refusals.js';

/**
 * Rule 8 for the lines of a purchase order, their numbers, the base unit they are kept in, and the note that a confirmed line got another
 * unit. Still to come here, after the write to the order: base quantity (rule 26), the amount and the order's total (rule 27), the price
 * when a person saves the line (rule 28), and what stays on a line that was confirmed (rule 31).
 */
export const KeepPurchaseOrderLineWithDraft = defineHook({
  name: 'erp_purchase_order_line_of_draft',
  label: 'A line changes only while its purchase order is a draft',
  object: 'erp_purchase_order_line',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: orderLineWrittenByHand('ordered_quantity', 'delivered_quantity', 'returned_quantity', 'to_replace_quantity', 'open_quantity'),
  refusals: refusals('ORDER_JUST_CHANGED', 'DOCUMENT_BUSY', 'UNIT_NOT_OF_ITEM', 'ORDER_LINE_GONE'),
  runAs: 'system', // the status of the order is read-only for a person
  body: {
    language: 'js',
    source: lineOfDraft(PURCHASE_ORDER) + SALES_ORDER_LINE_NAMED + BASE_UNIT_OF_ITEM + UNIT_CHANGED,
    capabilities: ['api.read', 'api.write'],
    // Somebody may be saving a hundred lines of the same order, for which this one waits.
    timeoutMs: 30_000,
  },
});
