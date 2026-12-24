import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';

/** Card 6: rule 40. */
export const ReverseDelivery = defineAction({
  name: 'erp_reverse_delivery',
  label: 'Reverse',
  objectName: 'erp_delivery',
  icon: 'undo-2',
  type: 'script',
  order: 9,
  locations: ['record'],
  requiredPermissions: ['erp_reverse_movement'],
  visible: P`record.status == 'posted'`,
  description: 'For a delivery that should never have been posted. Goods that really came back are a return.',
  submitText: 'Reverse',
  params: [{ name: 'delivery_date', label: 'Date', type: 'date', helpText: 'Leave empty for today. Not earlier than the delivery and not later than today.' }],
  successMessage: '{{ record.delivery_number }} is reversed by {{ result.delivery_number }}.',
  refreshAfter: true,
  ...notBuiltYet(['erp_reverse_movement']),
});

export const ReverseReceipt = defineAction({
  name: 'erp_reverse_receipt',
  label: 'Reverse',
  objectName: 'erp_purchase_receipt',
  icon: 'undo-2',
  type: 'script',
  order: 9,
  locations: ['record'],
  requiredPermissions: ['erp_reverse_movement'],
  visible: P`record.status == 'posted'`,
  description: 'For a receipt that should never have been posted. Goods that really came back are a return.',
  submitText: 'Reverse',
  params: [{ name: 'receipt_date', label: 'Date', type: 'date', helpText: 'Leave empty for today. Not earlier than the receipt and not later than today.' }],
  successMessage: '{{ record.receipt_number }} is reversed by {{ result.receipt_number }}.',
  refreshAfter: true,
  ...notBuiltYet(['erp_reverse_movement']),
});
