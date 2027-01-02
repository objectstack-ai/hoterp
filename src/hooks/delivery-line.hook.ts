import { defineHook } from '@objectstack/spec/data';
import { deliveryLineSaved } from '../logic/goods/deliveries-as-saved.js';
import { goodsLineWrittenByHand } from '../posting/drafts.js';
import { refusals } from '../posting/refusals.js';

export const KeepDeliveryLineWithDraft = defineHook({
  name: 'erp_delivery_line_of_draft',
  label: 'A line changes only while its delivery is a draft',
  object: 'erp_delivery_line',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: goodsLineWrittenByHand('sales_order'),
  refusals: refusals('JUST_POSTED', 'LINE_STAYS', 'LINE_WITHOUT_DOCUMENT', 'DOCUMENT_BUSY', 'UNIT_NOT_OF_ITEM', 'BARCODE_UNKNOWN', 'BARCODE_NOT_ORDERED', 'BARCODE_OF_ANOTHER_ITEM', 'BARCODE_OF_ANOTHER_UNIT', 'SHELF_ON_LINE', 'SHELF_NOT_POSSIBLE'),
  runAs: 'system', // the status of the delivery is read-only for a person
  handler: deliveryLineSaved,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 30_000,
});
