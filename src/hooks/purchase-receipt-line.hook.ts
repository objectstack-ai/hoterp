import { defineHook } from '@objectstack/spec/data';
import { MOVED_LINE_WRITTEN_BY_HAND, itemOfOrderLine, lineOfDraft, PURCHASE_RECEIPT } from '../posting/drafts.js';
import { refusals } from '../posting/refusals.js';

/**
 * Rule 8 for the lines of a receipt, their numbers, and the item from the order line. Still to come here, after the write to the receipt: the
 * barcode, and the base quantity (rule 33).
 */
export const KeepPurchaseReceiptLineWithDraft = defineHook({
  name: 'erp_purchase_receipt_line_of_draft',
  label: 'A line changes only while its receipt is a draft',
  object: 'erp_purchase_receipt_line',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: MOVED_LINE_WRITTEN_BY_HAND,
  refusals: refusals('JUST_POSTED', 'DOCUMENT_BUSY', 'UNIT_NOT_OF_ITEM', 'ORDER_LINE_GONE'),
  runAs: 'system', // the status of the receipt is read-only for a person
  body: {
    language: 'js',
    source: lineOfDraft(PURCHASE_RECEIPT) + itemOfOrderLine('erp_purchase_order'),
    capabilities: ['api.read', 'api.write'],
    // Somebody may be saving a hundred lines of the same receipt, for which this one waits.
    timeoutMs: 30_000,
  },
});
