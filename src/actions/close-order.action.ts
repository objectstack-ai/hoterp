import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';

/** Card 5: rule 32. */
export const CloseSalesOrder = defineAction({
  name: 'erp_close_sales_order',
  label: 'Close',
  objectName: 'erp_sales_order',
  icon: 'archive',
  type: 'script',
  order: 6,
  locations: ['record'],
  requiredPermissions: ['erp_keep_sales_orders'],
  visible: P`record.status == 'confirmed' || (record.status == 'draft' && record.first_confirmed_at != null)`,
  confirmText: 'Close {{ record.order_number }}? What is still open on it will not be delivered any more.',
  successMessage: '{{ record.order_number }} is closed.',
  refreshAfter: true,
  ...notBuiltYet(['erp_keep_sales_orders']),
});

export const ClosePurchaseOrder = defineAction({
  name: 'erp_close_purchase_order',
  label: 'Close',
  objectName: 'erp_purchase_order',
  icon: 'archive',
  type: 'script',
  order: 6,
  locations: ['record'],
  requiredPermissions: ['erp_keep_purchase_orders'],
  visible: P`record.status == 'confirmed' || (record.status == 'draft' && record.first_confirmed_at != null)`,
  confirmText: 'Close {{ record.order_number }}? What is still open on it will not come any more.',
  successMessage: '{{ record.order_number }} is closed.',
  refreshAfter: true,
  ...notBuiltYet(['erp_keep_purchase_orders']),
});
