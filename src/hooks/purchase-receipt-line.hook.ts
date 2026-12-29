import { defineHook } from '@objectstack/spec/data';
import { receiptLineSaved } from '../logic/goods/receipts-as-saved.js';
import { RECEIVED_LINE_REFUSALS } from '../outside/receiving.js';
import { goodsLineWrittenByHand } from '../posting/drafts.js';
import { refusals } from '../posting/refusals.js';

/**
 * Rule 8 for the lines of a receipt, their numbers, the order line from a barcode, and the item from the order line. **Card 6 owns
 * this file.** Post computes the base quantity (rule 33).
 */
export const KeepPurchaseReceiptLineWithDraft = defineHook({
  name: 'erp_purchase_receipt_line_of_draft',
  label: 'A line changes only while its receipt is a draft',
  object: 'erp_purchase_receipt_line',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: goodsLineWrittenByHand('purchase_order'),
  refusals: refusals(
    'JUST_POSTED', 'LINE_STAYS', 'LINE_WITHOUT_DOCUMENT', 'DOCUMENT_BUSY', 'UNIT_NOT_OF_ITEM', 'BARCODE_UNKNOWN', 'BARCODE_NOT_ORDERED', 'BARCODE_OF_ANOTHER_ITEM', 'BARCODE_OF_ANOTHER_UNIT', 'SHELF_ON_LINE', 'SHELF_NOT_POSSIBLE', 'HELD_LINE_STAYS',
    ...RECEIVED_LINE_REFUSALS,
  ),
  runAs: 'system', // the status of the receipt is read-only for a person
  handler: receiptLineSaved,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 30_000,
});
