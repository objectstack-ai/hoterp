import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { purchaseOrderLineGone, purchaseOrderLineSaved } from '../logic/orders/orders-as-saved.js';
import { ORDERED_LINE_REFUSALS } from '../outside/ordering.js';
import { KEPT_AT_CONFIRM, orderLineWrittenByHand, TAKEN_OF_BLANKET } from '../posting/drafts.js';
import { refusals } from '../posting/refusals.js';

/**
 * Rule 8 for the lines of a purchase order, their numbers, the base unit they are kept in, the warehouse of a line that names none, what the supplier
 * calls its item, and the note that a confirmed line got another unit. A line that is for another request line than before changes what is ordered for both
 * (rule 46). The base quantity is not written here: Confirm computes it (rule 26).
 * ⛔ The job that marks lines from before an update as outside work writes many of them at once, and what this hook adds to one would go to all (#768): so the mark is in the condition.
 */
export const KeepPurchaseOrderLineWithDraft = defineHook({
  name: 'erp_purchase_order_line_of_draft',
  label: 'A line changes only while its purchase order is a draft',
  object: 'erp_purchase_order_line',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: orderLineWrittenByHand('ordered_quantity', 'delivered_quantity', 'returned_quantity', 'to_replace_quantity', 'open_quantity', 'billed_quantity', 'to_bill_quantity', 'to_credit_quantity', 'not_here_quantity', 'rate_found', 'supplier_code', 'reopened', 'outside_work', ...KEPT_AT_CONFIRM, ...TAKEN_OF_BLANKET),
  refusals: refusals(
    'ORDER_JUST_CHANGED', 'WAITS_FOR_APPROVAL', 'LINE_STAYS', 'LINE_WITHOUT_DOCUMENT', 'DOCUMENT_BUSY', 'UNIT_NOT_OF_ITEM', 'LINE_KEEPS_ITEM', 'LINE_IS_NAMED', 'LINE_KEEPS_TAX_RATE', 'TAX_RATE_INACTIVE',
    'REQUEST_NOT_OPEN', ...ORDERED_LINE_REFUSALS,
  ),
  runAs: 'system', // the status of the order is read-only for a person
  handler: purchaseOrderLineSaved,
  capabilities: ['api.read', 'api.write'],
  // Somebody may be saving a hundred lines of the same order, for which this one waits.
  timeoutMs: 30_000,
});

/** What the order says of how far it is received and billed goes by the lines that are left. A line that was never confirmed changes neither, and the script is not entered for it. */
export const CountWithoutPurchaseOrderLine = defineHook({
  name: 'erp_purchase_order_line_gone',
  label: 'A deleted line no longer counts for how far its order is',
  object: 'erp_purchase_order_line',
  events: ['afterDelete'],
  condition: P`previous.ordered_quantity != null && previous.ordered_quantity > 0`,
  runAs: 'system',
  handler: purchaseOrderLineGone,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 30_000,
});
