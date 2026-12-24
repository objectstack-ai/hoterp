import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';

/** Card 5: rule 32. */
export const CancelSalesOrder = defineAction({
  name: 'erp_cancel_sales_order',
  label: 'Cancel Order',
  objectName: 'erp_sales_order',
  icon: 'ban',
  type: 'script',
  order: 7,
  locations: ['record'],
  requiredPermissions: ['erp_keep_sales_orders'],
  visible: P`record.status in ['draft', 'confirmed']`,
  confirmText: 'Cancel {{ record.order_number }} for good? An order of which something has been delivered is closed instead.',
  successMessage: '{{ record.order_number }} is cancelled.',
  refreshAfter: true,
  ...notBuiltYet(['erp_keep_sales_orders']),
});

export const CancelPurchaseOrder = defineAction({
  name: 'erp_cancel_purchase_order',
  label: 'Cancel Order',
  objectName: 'erp_purchase_order',
  icon: 'ban',
  type: 'script',
  order: 7,
  locations: ['record'],
  requiredPermissions: ['erp_keep_purchase_orders'],
  visible: P`record.status in ['draft', 'confirmed']`,
  confirmText: 'Cancel {{ record.order_number }} for good? An order of which something has come is closed instead.',
  successMessage: '{{ record.order_number }} is cancelled.',
  refreshAfter: true,
  ...notBuiltYet(['erp_keep_purchase_orders']),
});
