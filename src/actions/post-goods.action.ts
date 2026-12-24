import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';

/** Card 6: rules 33 to 35, 38, 39, 42, 44 and 45. Sales posts a delivery that has only services. */
export const PostDelivery = defineAction({
  name: 'erp_post_delivery',
  label: 'Post',
  objectName: 'erp_delivery',
  icon: 'check',
  type: 'script',
  variant: 'primary',
  order: 1,
  locations: ['record'],
  visible: P`record.status == 'draft'`,
  confirmText: 'Post {{ record.delivery_number }}? It can no longer be changed then, only reversed.',
  successMessage: '{{ record.delivery_number }} is posted.',
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Posts a draft delivery or a return: changes what is on hand, writes the stock ledger, and changes what is open on the order. It cannot be edited afterwards, only reversed.',
  },
  ...notBuiltYet(['erp_post_movement', 'erp_enter_deliveries']),
});

export const PostReceipt = defineAction({
  name: 'erp_post_receipt',
  label: 'Post',
  objectName: 'erp_purchase_receipt',
  icon: 'check',
  type: 'script',
  variant: 'primary',
  order: 1,
  locations: ['record'],
  requiredPermissions: ['erp_post_movement'],
  visible: P`record.status == 'draft'`,
  confirmText: 'Post {{ record.receipt_number }}? It can no longer be changed then, only reversed.',
  successMessage: '{{ record.receipt_number }} is posted.',
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Posts a draft receipt or a return: changes what is on hand, writes the stock ledger, and changes what is open on the order. It cannot be edited afterwards, only reversed.',
  },
  ...notBuiltYet(['erp_post_movement']),
});
