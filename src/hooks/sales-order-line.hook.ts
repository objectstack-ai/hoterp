import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { salesOrderLineGone, salesOrderLineRestored, salesOrderLineSaved } from '../logic/orders/orders-as-saved.js';
import { KEPT_AT_CONFIRM, orderLineWrittenByHand } from '../posting/drafts.js';
import { refusals } from '../posting/refusals.js';

/**
 * Rule 8 for the lines of a sales order, their numbers, the base unit they are kept in, the warehouse of a line that names none, and the note that
 * a confirmed line got another unit. The base quantity is not written here: Confirm computes it (rule 26).
 */
export const KeepSalesOrderLineWithDraft = defineHook({
  name: 'erp_sales_order_line_of_draft',
  label: 'A line changes only while its sales order is a draft',
  object: 'erp_sales_order_line',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: orderLineWrittenByHand('ordered_quantity', 'delivered_quantity', 'returned_quantity', 'to_replace_quantity', 'open_quantity', 'billed_quantity', 'to_bill_quantity', 'to_credit_quantity', 'rate_found', 'reopened', 'reserved_quantity', ...KEPT_AT_CONFIRM),
  refusals: refusals('ORDER_JUST_CHANGED', 'LINE_STAYS', 'LINE_WITHOUT_DOCUMENT', 'DOCUMENT_BUSY', 'UNIT_NOT_OF_ITEM', 'LINE_KEEPS_ITEM', 'LINE_IS_NAMED', 'LINE_KEEPS_TAX_RATE', 'TAX_RATE_INACTIVE'),
  runAs: 'system', // the status of the order is read-only for a person
  handler: salesOrderLineSaved,
  capabilities: ['api.read', 'api.write'],
  // Somebody may be saving a hundred lines of the same order, for which this one waits.
  timeoutMs: 30_000,
});

/** What the order says of how far it is delivered and billed goes by the lines that are left. A line that was never confirmed changes neither, and the script is not entered for it. */
export const CountWithoutSalesOrderLine = defineHook({
  name: 'erp_sales_order_line_gone',
  label: 'A deleted line no longer counts for how far its order is',
  object: 'erp_sales_order_line',
  events: ['afterDelete'],
  condition: P`previous.ordered_quantity != null && previous.ordered_quantity > 0`,
  runAs: 'system',
  handler: salesOrderLineGone,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 30_000,
});

/** Rule 25a of stage 1: nothing of its last Confirm counts for a line that comes back from the recycle bin. */
export const RestoredSalesOrderLine = defineHook({
  name: 'erp_sales_order_line_restored',
  label: 'A restored line is as one that was never confirmed',
  object: 'erp_sales_order_line',
  events: ['afterRestore'],
  onError: 'abort',
  condition: P`record.confirmed == true`,
  runAs: 'system', // what Confirm writes is read-only for a person
  handler: salesOrderLineRestored,
  capabilities: ['api.write'],
});
