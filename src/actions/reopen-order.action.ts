import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';

/** Card 5: rule 30. */
export const ReopenSalesOrder = defineAction({
  name: 'erp_reopen_sales_order',
  label: 'Reopen',
  objectName: 'erp_sales_order',
  icon: 'pencil',
  type: 'script',
  order: 5,
  locations: ['record'],
  requiredPermissions: ['erp_keep_sales_orders'],
  visible: P`record.status in ['confirmed', 'closed']`,
  confirmText: 'Reopen {{ record.order_number }} to change it? Nothing is delivered for it until it is confirmed again.',
  successMessage: '{{ record.order_number }} can be changed now. Confirm it when you are done.',
  refreshAfter: true,
  ...notBuiltYet(['erp_keep_sales_orders']),
});

export const ReopenPurchaseOrder = defineAction({
  name: 'erp_reopen_purchase_order',
  label: 'Reopen',
  objectName: 'erp_purchase_order',
  icon: 'pencil',
  type: 'script',
  order: 5,
  locations: ['record'],
  requiredPermissions: ['erp_keep_purchase_orders'],
  visible: P`record.status in ['confirmed', 'closed']`,
  confirmText: 'Reopen {{ record.order_number }} to change it? Nothing is received for it until it is confirmed again.',
  successMessage: '{{ record.order_number }} can be changed now. Confirm it when you are done.',
  refreshAfter: true,
  ...notBuiltYet(['erp_keep_purchase_orders']),
});
