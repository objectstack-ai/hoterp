import { defineHook } from '@objectstack/spec/data';
import { BASE_QUANTITY_GONE, MOVED_LINE_WRITTEN_BY_HAND, itemOfOrderLine, lineOfDraft, DELIVERY } from '../posting/drafts.js';
import { refusals } from '../posting/refusals.js';
import { orderLineOfBarcode } from '../posting/scanned.js';

/**
 * Rule 8 for the lines of a delivery, their numbers, the order line from a barcode, the item from the order line, and the address of a delivery made by
 * hand. **Card 6 owns this file.** Post computes the base quantity (rule 33).
 * An import runs this for all its lines before it saves the first, so the first line is known by its number and not by looking for others.
 */
const ADDRESS = `
      if (joins && named && line.line_number === 1) {
        const { delivery_address } = await ctx.api.object('erp_delivery').findOne({ where: { id }, fields: ['id', 'delivery_address'] });
        const order = !delivery_address && (await ctx.api.object('erp_sales_order').findOne({ where: { id: named.sales_order }, fields: ['id', 'delivery_address'] }));
        if (order?.delivery_address) await ctx.api.object('erp_delivery').update({ id, delivery_address: order.delivery_address });
      }
`;

export const KeepDeliveryLineWithDraft = defineHook({
  name: 'erp_delivery_line_of_draft',
  label: 'A line changes only while its delivery is a draft',
  object: 'erp_delivery_line',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: MOVED_LINE_WRITTEN_BY_HAND,
  refusals: refusals('JUST_POSTED', 'LINE_STAYS', 'LINE_WITHOUT_DOCUMENT', 'DOCUMENT_BUSY', 'UNIT_NOT_OF_ITEM', 'BARCODE_UNKNOWN', 'BARCODE_NOT_ORDERED', 'BARCODE_OF_ANOTHER_ITEM', 'BARCODE_OF_ANOTHER_UNIT'),
  runAs: 'system', // the status of the delivery is read-only for a person
  body: {
    language: 'js',
    source: lineOfDraft(DELIVERY) + orderLineOfBarcode(DELIVERY) + itemOfOrderLine('erp_sales_order') + BASE_QUANTITY_GONE + ADDRESS,
    capabilities: ['api.read', 'api.write'],
    // Somebody may be saving a hundred lines of the same delivery, for which this one waits.
    timeoutMs: 30_000,
  },
});
