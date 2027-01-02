import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { blanketPurchaseOrderLineSaved, blanketPurchaseOrderSaved, blanketSalesOrderLineSaved, blanketSalesOrderSaved } from '../logic/blanket/blanket-as-saved.js';
import { blanketWrittenByHand, orderLineWrittenByHand } from '../posting/drafts.js';
import { purchaseOrderLineFromBlanket, salesOrderLineFromBlanket } from '../logic/blanket/on-order-line.js';
import { refusals } from '../posting/refusals.js';

/** Rule 8 for a blanket order and its lines: a change that is saved while someone confirms, closes or cancels it is either part of that or refused. And what stays once it was confirmed: rule 322. */
const SAVES = ['beforeInsert' as const, 'beforeUpdate' as const, 'beforeDelete' as const];
const document = {
  events: SAVES,
  condition: blanketWrittenByHand,
  refusals: refusals('BLANKET_JUST_CHANGED', 'BLANKET_WAS_CONFIRMED', 'BLANKET_KEEPS_PARTY', 'CURRENCY_MISSING'),
  runAs: 'system' as const, // the status is read-only for a person
  capabilities: ['api.read' as const, 'api.write' as const],
  timeoutMs: 30_000,
};
const lines = {
  events: SAVES,
  condition: orderLineWrittenByHand('agreed_quantity', 'taken_quantity', 'left_quantity', 'document_status'),
  refusals: refusals('BLANKET_JUST_CHANGED', 'LINE_STAYS', 'LINE_WITHOUT_DOCUMENT', 'DOCUMENT_BUSY', 'UNIT_NOT_OF_ITEM', 'BLANKET_LINE_KEEPS_ITEM', 'BLANKET_LINE_IS_NAMED'),
  runAs: 'system' as const,
  capabilities: ['api.read' as const, 'api.write' as const],
  // Somebody may be saving a hundred lines of the same blanket order, for which this one waits.
  timeoutMs: 30_000,
};

export const KeepBlanketSalesOrderWithDraft = defineHook({
  name: 'erp_blanket_sales_order_of_draft', label: 'A blanket sales order changes only while it is a draft', object: 'erp_blanket_sales_order', ...document, handler: blanketSalesOrderSaved,
});
export const KeepBlanketPurchaseOrderWithDraft = defineHook({
  name: 'erp_blanket_purchase_order_of_draft', label: 'A blanket purchase order changes only while it is a draft', object: 'erp_blanket_purchase_order', ...document, handler: blanketPurchaseOrderSaved,
});
export const KeepBlanketSalesOrderLineWithDraft = defineHook({
  name: 'erp_blanket_sales_order_line_of_draft', label: 'A line changes only while its blanket sales order is a draft', object: 'erp_blanket_sales_order_line', ...lines, handler: blanketSalesOrderLineSaved,
});
export const KeepBlanketPurchaseOrderLineWithDraft = defineHook({
  name: 'erp_blanket_purchase_order_line_of_draft', label: 'A line changes only while its blanket purchase order is a draft', object: 'erp_blanket_purchase_order_line', ...lines, handler: blanketPurchaseOrderLineSaved,
});

/**
 * Which blanket order line an order line is taken from, and the agreed price: rules 324, 325 and 327. Not a part of the hook of the line, whose script would be too large with it. A new line that comes with its number is
 * written by an action, which has looked already.
 */
const fromBlanket = {
  events: SAVES,
  priority: 50, // before the hook of the line, which works out amount and total
  condition: P`previous == null ? record.line_number == null : (previous.blanket_order_line != null || record.blanket_order_line != null || record.item != previous.item)`,
  refusals: refusals('NOT_FROM_THIS_BLANKET', 'KEEPS_BLANKET_LINE', 'LINE_TAKES'),
  runAs: 'system' as const, // whoever enters an order need not see what is left
  capabilities: ['api.read' as const],
  timeoutMs: 30_000,
};
export const TakeSalesOrderLineFromBlanket = defineHook({
  name: 'erp_sales_order_line_from_blanket', label: 'A sales order line finds its blanket order', object: 'erp_sales_order_line', ...fromBlanket, handler: salesOrderLineFromBlanket,
});
export const TakePurchaseOrderLineFromBlanket = defineHook({
  name: 'erp_purchase_order_line_from_blanket', label: 'A purchase order line finds its blanket order', object: 'erp_purchase_order_line', ...fromBlanket,
  // Also when it gets another operation: its item is then the service of that operation (rule 272 of docs/stages/05/design.md).
  condition: P`previous == null ? record.line_number == null : (previous.blanket_order_line != null || record.blanket_order_line != null || record.item != previous.item || record.work_order_operation != previous.work_order_operation)`,
  handler: purchaseOrderLineFromBlanket,
});
