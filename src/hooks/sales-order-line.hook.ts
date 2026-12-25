import { defineHook } from '@objectstack/spec/data';
import { TAX_ON_ORDERS, taxOnOrderLine } from '../money/tax-on-orders.js';
import { keptOnLine } from '../posting/confirmed-before.js';
import { itemOfLine, KEPT_AT_CONFIRM, lineOfDraft, orderLineWrittenByHand, SALES_ORDER, UNIT_CHANGED } from '../posting/drafts.js';
import { PRICING, priceOnLine } from '../posting/pricing.js';
import { ORDER_LINE_QUANTITY, QUANTITIES } from '../posting/quantities.js';
import { refusals } from '../posting/refusals.js';

/**
 * Rule 8 for the lines of a sales order, their numbers, the base unit they are kept in, the warehouse of a line that names none, and the note that
 * a confirmed line got another unit. The base quantity is not written here: Confirm computes it (rule 26).
 *
 * ⛔ Cards write in the shared texts and not here: `keptOnLine` (rule 31) is card 5's (#90), `priceOnLine` (rules 27 and 28) card 4's (#89). A new refusal is
 * the one thing to add to this file.
 */
export const KeepSalesOrderLineWithDraft = defineHook({
  name: 'erp_sales_order_line_of_draft',
  label: 'A line changes only while its sales order is a draft',
  object: 'erp_sales_order_line',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: orderLineWrittenByHand('ordered_quantity', 'delivered_quantity', 'returned_quantity', 'to_replace_quantity', 'open_quantity', 'billed_quantity', 'to_bill_quantity', 'rate_found', 'reopened', 'reserved_quantity', ...KEPT_AT_CONFIRM),
  refusals: refusals('ORDER_JUST_CHANGED', 'LINE_STAYS', 'LINE_WITHOUT_DOCUMENT', 'DOCUMENT_BUSY', 'UNIT_NOT_OF_ITEM', 'LINE_KEEPS_ITEM', 'LINE_IS_NAMED', 'LINE_KEEPS_TAX_RATE', 'TAX_RATE_INACTIVE'),
  runAs: 'system', // the status of the order is read-only for a person
  body: {
    language: 'js',
    // ⛔ In this order: the order is taken first, and each text uses what the ones before it leave.
    source: QUANTITIES + ORDER_LINE_QUANTITY + PRICING + TAX_ON_ORDERS + lineOfDraft(SALES_ORDER) + itemOfLine(SALES_ORDER) + UNIT_CHANGED + keptOnLine(SALES_ORDER) + priceOnLine(SALES_ORDER) + taxOnOrderLine(SALES_ORDER),
    capabilities: ['api.read', 'api.write'],
    // Somebody may be saving a hundred lines of the same order, for which this one waits.
    timeoutMs: 30_000,
  },
});
