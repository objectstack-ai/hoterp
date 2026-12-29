import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { purchaseOrderLineGone, purchaseOrderLineRestored, purchaseOrderLineSaved } from '../logic/orders/orders-as-saved.js';
import { ORDERED_LINE_REFUSALS } from '../outside/ordering.js';
import { KEPT_AT_CONFIRM, orderLineWrittenByHand } from '../posting/drafts.js';
import { refusals } from '../posting/refusals.js';

/**
 * Rule 8 for the lines of a purchase order, their numbers, the base unit they are kept in, the warehouse of a line that names none, what the supplier
 * calls its item, and the note that a confirmed line got another unit. A line that is for another request line than before changes what is ordered for both
 * (rule 46). The base quantity is not written here: Confirm computes it (rule 26).
 */
export const KeepPurchaseOrderLineWithDraft = defineHook({
  name: 'erp_purchase_order_line_of_draft',
  label: 'A line changes only while its purchase order is a draft',
  object: 'erp_purchase_order_line',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: orderLineWrittenByHand('ordered_quantity', 'delivered_quantity', 'returned_quantity', 'to_replace_quantity', 'open_quantity', 'billed_quantity', 'to_bill_quantity', 'to_credit_quantity', 'not_here_quantity', 'rate_found', 'supplier_code', 'reopened', ...KEPT_AT_CONFIRM),
  refusals: refusals(
    'ORDER_JUST_CHANGED', 'LINE_STAYS', 'LINE_WITHOUT_DOCUMENT', 'DOCUMENT_BUSY', 'UNIT_NOT_OF_ITEM', 'LINE_KEEPS_ITEM', 'LINE_IS_NAMED', 'LINE_KEEPS_TAX_RATE', 'TAX_RATE_INACTIVE',
    'REQUEST_NOT_OPEN', ...ORDERED_LINE_REFUSALS,
  ),
  runAs: 'system', // the status of the order is read-only for a person
  handler: purchaseOrderLineSaved,
  capabilities: ['api.read', 'api.write'],
  // Somebody may be saving a hundred lines of the same order, for which this one waits.
  timeoutMs: 30_000,
});

/** A line that comes back from the recycle bin counts for its request line again (rule 46). One that was never confirmed has ordered nothing. */
export const CountRestoredPurchaseOrderLine = defineHook({
  name: 'erp_purchase_order_line_restored',
  label: 'A restored line counts for its request again',
  object: 'erp_purchase_order_line',
  events: ['afterRestore'],
  condition: P`record.confirmed == true && !isBlank(record.purchase_request_line)`,
  refusals: refusals('DOCUMENT_BUSY'),
  runAs: 'system',
  handler: purchaseOrderLineRestored,
  capabilities: ['api.read', 'api.write'],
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
