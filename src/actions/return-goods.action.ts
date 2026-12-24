import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';

/** Card 9: rules 38 and 39. */
export const ReturnDelivery = defineAction({
  name: 'erp_return_delivery',
  label: 'Return',
  objectName: 'erp_delivery',
  icon: 'corner-up-left',
  type: 'script',
  order: 4,
  locations: ['record'],
  requiredPermissions: ['erp_enter_deliveries'],
  visible: P`record.status == 'posted' && record.kind == 'delivery'`,
  description: 'Makes a draft return with everything that has not come back yet.',
  successMessage: '{{ result.delivery_number }} is a draft return.',
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_delivery/record/${result.id}' },
  ...notBuiltYet(['erp_enter_deliveries']),
});

export const ReturnReceipt = defineAction({
  name: 'erp_return_receipt',
  label: 'Return',
  objectName: 'erp_purchase_receipt',
  icon: 'corner-up-left',
  type: 'script',
  order: 4,
  locations: ['record'],
  requiredPermissions: ['erp_enter_receipts'],
  visible: P`record.status == 'posted' && record.kind == 'receipt'`,
  description: 'Makes a draft return with everything that has not gone back yet.',
  successMessage: '{{ result.receipt_number }} is a draft return.',
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_purchase_receipt/record/${result.id}' },
  ...notBuiltYet(['erp_enter_receipts']),
});
