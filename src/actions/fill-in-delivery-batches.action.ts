import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { fillInDelivery } from '../logic/stock/fill-in-batches.js';
import { refusals } from '../posting/refusals.js';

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
  handler: fillInDelivery,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
