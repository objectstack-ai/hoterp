import { defineHook } from '@objectstack/spec/data';
import { MOVED_LINE_WRITTEN_BY_HAND, itemOfOrderLine, lineOfDraft, DELIVERY } from '../posting/drafts.js';
import { refusals } from '../posting/refusals.js';
import { orderLineOfBarcode } from '../posting/scanned.js';

/**
 * Rule 8 for the lines of a delivery, their numbers, the order line from a barcode, and the item from the order line. **Card 6 owns this file.** Still to come, after the write to
 * the delivery: the address of a delivery that is made by hand, from the order of its first line. Post computes the base quantity (rule 33).
 */
export const KeepDeliveryLineWithDraft = defineHook({
  name: 'erp_delivery_line_of_draft',
  label: 'A line changes only while its delivery is a draft',
  object: 'erp_delivery_line',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: MOVED_LINE_WRITTEN_BY_HAND,
  refusals: refusals('JUST_POSTED', 'LINE_STAYS', 'DOCUMENT_BUSY', 'UNIT_NOT_OF_ITEM', 'BARCODE_UNKNOWN', 'BARCODE_NOT_ORDERED', 'BARCODE_OF_ANOTHER_ITEM', 'BARCODE_OF_ANOTHER_UNIT'),
  runAs: 'system', // the status of the delivery is read-only for a person
  body: {
    language: 'js',
    source: lineOfDraft(DELIVERY) + orderLineOfBarcode(DELIVERY) + itemOfOrderLine('erp_sales_order'),
    capabilities: ['api.read', 'api.write'],
    // Somebody may be saving a hundred lines of the same delivery, for which this one waits.
    timeoutMs: 30_000,
  },
});
