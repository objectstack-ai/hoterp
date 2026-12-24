import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';

/** Card 5: rules 26, 29, 31, and for a sales order rule 41. */
export const ConfirmSalesOrder = defineAction({
  name: 'erp_confirm_sales_order',
  label: 'Confirm',
  objectName: 'erp_sales_order',
  icon: 'check',
  type: 'script',
  variant: 'primary',
  order: 1,
  locations: ['record'],
  requiredPermissions: ['erp_keep_sales_orders'],
  visible: P`record.status == 'draft'`,
  confirmText: 'Confirm {{ record.order_number }}? To change it afterwards, reopen it.',
  successMessage: '{{ record.order_number }} is confirmed.',
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Confirms a draft sales order: from then on it can be delivered, and stock is reserved for it as far as it is free. To change a confirmed order, reopen it and confirm it again.',
  },
  ...notBuiltYet(['erp_keep_sales_orders']),
});

export const ConfirmPurchaseOrder = defineAction({
  name: 'erp_confirm_purchase_order',
  label: 'Confirm',
  objectName: 'erp_purchase_order',
  icon: 'check',
  type: 'script',
  variant: 'primary',
  order: 1,
  locations: ['record'],
  requiredPermissions: ['erp_keep_purchase_orders'],
  visible: P`record.status == 'draft'`,
  confirmText: 'Confirm {{ record.order_number }}? To change it afterwards, reopen it.',
  successMessage: '{{ record.order_number }} is confirmed.',
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Confirms a draft purchase order: from then on goods can be received for it. To change a confirmed order, reopen it and confirm it again.',
  },
  ...notBuiltYet(['erp_keep_purchase_orders']),
});
