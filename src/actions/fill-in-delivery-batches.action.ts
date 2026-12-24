import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';

/** Card 6: rule 37. */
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
  refreshAfter: true,
  ...notBuiltYet(['erp_enter_deliveries']),
});
