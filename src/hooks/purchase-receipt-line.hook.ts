import { defineHook } from '@objectstack/spec/data';
import { BASE_QUANTITY_GONE, MOVED_LINE_WRITTEN_BY_HAND, itemOfOrderLine, lineOfDraft, PURCHASE_RECEIPT } from '../posting/drafts.js';
import { refusals } from '../posting/refusals.js';

/**
 * Rule 8 for the lines of a receipt, their numbers, and the item from the order line. **Card 6 owns this file.** Still to come, after the write to
 * the receipt: the barcode. Post computes the base quantity (rule 33).
 */
export const KeepPurchaseReceiptLineWithDraft = defineHook({
  name: 'erp_purchase_receipt_line_of_draft',
  label: 'A line changes only while its receipt is a draft',
  object: 'erp_purchase_receipt_line',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: MOVED_LINE_WRITTEN_BY_HAND,
  refusals: refusals('JUST_POSTED', 'LINE_STAYS', 'DOCUMENT_BUSY', 'UNIT_NOT_OF_ITEM'),
  runAs: 'system', // the status of the receipt is read-only for a person
  body: {
    language: 'js',
    source: lineOfDraft(PURCHASE_RECEIPT) + itemOfOrderLine('erp_purchase_order') + BASE_QUANTITY_GONE,
    capabilities: ['api.read', 'api.write'],
    // Somebody may be saving a hundred lines of the same receipt, for which this one waits.
    timeoutMs: 30_000,
  },
});
