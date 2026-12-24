import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { DELIVERY } from '../posting/drafts.js';
import { refusals } from '../posting/refusals.js';
import { fillInBody } from './fill-in-batches.action.js';

/** Rule 37 of docs/stages/02/design.md: rule 17 on a draft delivery. */
export const FillInDeliveryBatches = defineAction({
  name: 'erp_fill_in_delivery_batches',
  label: 'Fill in Batches',
  objectName: 'erp_delivery',
  icon: 'layers',
  type: 'script',
  order: 3,
  locations: ['record'],
  requiredPermissions: ['erp_enter_deliveries'],
  visible: P`record.status == 'draft' && record.kind == 'delivery'`,
  description: 'Splits each line without a batch over the batches on hand, the one that expires first coming first.',
  successMessage: 'Batches are filled in.',
  outcomeMessages: {
    partly: 'Not every line has a batch. Lines still without one: {{ result.left }}.',
    nothing: 'No line needs a batch.',
  },
  refreshAfter: true,
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'ALREADY_POSTED', 'NOTHING_TO_FILL', 'TOO_MANY_LINES', 'WAREHOUSE_MISSING', 'ORDER_LINE_MISSING'),
  body: fillInBody({
    ...DELIVERY,
    date: 'delivery_date',
    warehouse: 'warehouse',
    capability: 'erp_enter_deliveries',
    // A delivery of services has no warehouse, and nothing on it needs a batch.
    refuse: `if (movement.kind !== 'delivery') throw { code: 'NOTHING_TO_FILL', reason: 'returned' };
  const nameless = lines.find((line) => !line.item);
  if (nameless) throw { code: 'ORDER_LINE_MISSING', params: { line: String(nameless.line_number) } };`,
    refuseWithout: `if (without.length && !warehouse) throw { code: 'WAREHOUSE_MISSING', reason: 'filling', params: { document } };`,
    kept: ['order_line', 'base_unit'],
  }),
});
