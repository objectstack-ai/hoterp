import { defineHook } from '@objectstack/spec/data';
import { outsideOnReceiptLine, RECEIVED_LINE_REFUSALS } from '../outside/receiving.js';
import { BASE_QUANTITY_GONE, MOVED_LINE_WRITTEN_BY_HAND, itemOfOrderLine, lineOfDraft, PURCHASE_RECEIPT } from '../posting/drafts.js';
import { QUANTITIES } from '../posting/quantities.js';
import { refusals } from '../posting/refusals.js';
import { orderLineOfBarcode } from '../posting/scanned.js';
import { HELD_LINE } from '../quality/held-line.js';

const HELD_STAYS = `
      if (byPerson && ctx.event === 'beforeUpdate' && before.hold) await heldLineStays(before, line, await ctx.api.object('erp_item').findOne({ where: { id: line.item } }));
`;

/**
 * Rule 8 for the lines of a receipt, their numbers, the order line from a barcode, and the item from the order line. **Card 6 owns
 * this file.** Post computes the base quantity (rule 33).
 */
export const KeepPurchaseReceiptLineWithDraft = defineHook({
  name: 'erp_purchase_receipt_line_of_draft',
  label: 'A line changes only while its receipt is a draft',
  object: 'erp_purchase_receipt_line',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: MOVED_LINE_WRITTEN_BY_HAND,
  refusals: refusals(
    'JUST_POSTED', 'LINE_STAYS', 'LINE_WITHOUT_DOCUMENT', 'DOCUMENT_BUSY', 'UNIT_NOT_OF_ITEM', 'BARCODE_UNKNOWN', 'BARCODE_NOT_ORDERED', 'BARCODE_OF_ANOTHER_ITEM', 'BARCODE_OF_ANOTHER_UNIT', 'HELD_LINE_STAYS',
    ...RECEIVED_LINE_REFUSALS,
  ),
  runAs: 'system', // the status of the receipt is read-only for a person
  body: {
    language: 'js',
    source: lineOfDraft(PURCHASE_RECEIPT) + orderLineOfBarcode(PURCHASE_RECEIPT) + itemOfOrderLine('erp_purchase_order') + outsideOnReceiptLine + QUANTITIES + HELD_LINE + HELD_STAYS + BASE_QUANTITY_GONE,
    capabilities: ['api.read', 'api.write'],
    // Somebody may be saving a hundred lines of the same receipt, for which this one waits.
    timeoutMs: 30_000,
  },
});
