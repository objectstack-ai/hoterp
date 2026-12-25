import { defineHook } from '@objectstack/spec/data';
import { TAX_ON_ORDERS, taxOnOrderLine } from '../money/tax-on-orders.js';
import { ORDERED_LINE_REFUSALS, outsideOnOrderLine, outsideOrderLineSaved } from '../outside/ordering.js';
import { keptOnLine } from '../posting/confirmed-before.js';
import { itemOfLine, KEPT_AT_CONFIRM, lineOfDraft, orderLineWrittenByHand, PURCHASE_ORDER, UNIT_CHANGED } from '../posting/drafts.js';
import { PRICING, priceOnLine } from '../posting/pricing.js';
import { ORDER_LINE_QUANTITY, QUANTITIES } from '../posting/quantities.js';
import { refusals } from '../posting/refusals.js';
import { READING, REFUSE_REQUEST, REQUEST_OF_LINE, REQUESTED } from '../posting/requests.js';
import { SUPPLIER_CODES, supplierCodeOnLine } from '../posting/supplier-codes.js';

/**
 * Rule 8 for the lines of a purchase order, their numbers, the base unit they are kept in, the warehouse of a line that names none, what the supplier
 * calls its item, and the note that a confirmed line got another unit. A line that is for another request line than before changes what is ordered for both
 * (rule 46). The base quantity is not written here: Confirm computes it (rule 26).
 *
 * ⛔ Cards write in the shared texts and not here: `keptOnLine` (rule 31) is card 5's (#90), `priceOnLine` (rules 27 and 28) card 4's (#89). A new refusal is
 * the one thing to add to this file. What is said of outside work is in src/outside/ordering.ts.
 */
export const KeepPurchaseOrderLineWithDraft = defineHook({
  name: 'erp_purchase_order_line_of_draft',
  label: 'A line changes only while its purchase order is a draft',
  object: 'erp_purchase_order_line',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: orderLineWrittenByHand('ordered_quantity', 'delivered_quantity', 'returned_quantity', 'to_replace_quantity', 'open_quantity', 'billed_quantity', 'to_bill_quantity', 'rate_found', 'supplier_code', 'reopened', ...KEPT_AT_CONFIRM),
  refusals: refusals(
    'ORDER_JUST_CHANGED', 'LINE_STAYS', 'LINE_WITHOUT_DOCUMENT', 'DOCUMENT_BUSY', 'UNIT_NOT_OF_ITEM', 'LINE_KEEPS_ITEM', 'LINE_IS_NAMED', 'LINE_KEEPS_TAX_RATE', 'TAX_RATE_INACTIVE',
    'REQUEST_NOT_OPEN', ...ORDERED_LINE_REFUSALS,
  ),
  runAs: 'system', // the status of the order is read-only for a person
  body: {
    language: 'js',
    // ⛔ In this order: the order is taken first, and each text uses what the ones before it leave.
    source:
      QUANTITIES + ORDER_LINE_QUANTITY + PRICING + TAX_ON_ORDERS + SUPPLIER_CODES + READING + REQUESTED + REFUSE_REQUEST +
      lineOfDraft(PURCHASE_ORDER) + outsideOnOrderLine + itemOfLine(PURCHASE_ORDER) + UNIT_CHANGED + keptOnLine(PURCHASE_ORDER) + supplierCodeOnLine(PURCHASE_ORDER) +
      priceOnLine(PURCHASE_ORDER) + taxOnOrderLine(PURCHASE_ORDER) + REQUEST_OF_LINE + outsideOrderLineSaved,
    capabilities: ['api.read', 'api.write'],
    // Somebody may be saving a hundred lines of the same order, for which this one waits.
    timeoutMs: 30_000,
  },
});
