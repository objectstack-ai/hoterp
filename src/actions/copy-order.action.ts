import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';

/** Card 5: rule 30. */
export const CopySalesOrder = defineAction({
  name: 'erp_copy_sales_order',
  label: 'Copy',
  objectName: 'erp_sales_order',
  icon: 'copy',
  type: 'script',
  order: 10,
  locations: ['record'],
  requiredPermissions: ['erp_keep_sales_orders'],
  description: 'Makes a new draft with the same lines and prices, dated today.',
  successMessage: '{{ result.order_number }} is a new draft with the same lines.',
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_sales_order/record/${result.id}' },
  ...notBuiltYet(['erp_keep_sales_orders']),
});

export const CopyPurchaseOrder = defineAction({
  name: 'erp_copy_purchase_order',
  label: 'Copy',
  objectName: 'erp_purchase_order',
  icon: 'copy',
  type: 'script',
  order: 10,
  locations: ['record'],
  requiredPermissions: ['erp_keep_purchase_orders'],
  description: 'Makes a new draft with the same lines and prices, dated today.',
  successMessage: '{{ result.order_number }} is a new draft with the same lines.',
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_purchase_order/record/${result.id}' },
  ...notBuiltYet(['erp_keep_purchase_orders']),
});
