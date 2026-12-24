import { defineHook } from '@objectstack/spec/data';
import { BASE_QUANTITY_GONE, MOVED_LINE_WRITTEN_BY_HAND, itemOfOrderLine, lineOfDraft, DELIVERY } from '../posting/drafts.js';
import { refusals } from '../posting/refusals.js';

/**
 * Rule 8 for the lines of a delivery, their numbers, the item from the order line, and the address of a delivery made by hand. **Card 6 owns this
 * file.** Still to come, after the write to the delivery: the barcode. Post computes the base quantity (rule 33).
 */
const ADDRESS = `
      if (joins && named) {
        const { delivery_address } = await ctx.api.object('erp_delivery').findOne({ where: { id }, fields: ['id', 'delivery_address'] });
        const first = !delivery_address && !(await ctx.api.object('erp_delivery_line').findOne({ where: { delivery: id }, fields: ['id'] }));
        const order = first && (await ctx.api.object('erp_sales_order').findOne({ where: { id: named.sales_order }, fields: ['id', 'delivery_address'] }));
        if (order?.delivery_address) await ctx.api.object('erp_delivery').update({ id, delivery_address: order.delivery_address });
      }
`;

export const KeepDeliveryLineWithDraft = defineHook({
  name: 'erp_delivery_line_of_draft',
  label: 'A line changes only while its delivery is a draft',
  object: 'erp_delivery_line',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: MOVED_LINE_WRITTEN_BY_HAND,
  refusals: refusals('JUST_POSTED', 'LINE_STAYS', 'DOCUMENT_BUSY', 'UNIT_NOT_OF_ITEM'),
  runAs: 'system', // the status of the delivery is read-only for a person
  body: {
    language: 'js',
    source: lineOfDraft(DELIVERY) + itemOfOrderLine('erp_sales_order') + BASE_QUANTITY_GONE + ADDRESS,
    capabilities: ['api.read', 'api.write'],
    // Somebody may be saving a hundred lines of the same delivery, for which this one waits.
    timeoutMs: 30_000,
  },
});
