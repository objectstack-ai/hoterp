import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';
import { TICKED_ROWS } from './ticked.js';

/** Card 8: rule 47. Runs once for all ticked levels: the views of the reorder levels name it (`bulkActionDefs`). */
export const OrderLowStock = defineAction({
  name: 'erp_order_low_stock',
  label: 'Order',
  objectName: 'erp_reorder_level',
  icon: 'shopping-cart',
  type: 'script',
  ...TICKED_ROWS,
  requiredPermissions: ['erp_keep_purchase_orders'],
  description: 'Makes draft purchase orders for what is low, one for each supplier.',
  params: [
    { name: 'supplier', label: 'Supplier', type: 'lookup', reference: 'erp_supplier', helpText: 'Leave empty to order each item from its preferred supplier.' },
  ],
  successMessage: 'Draft purchase orders are made: {{ result.orders }}.',
  refreshAfter: true,
  ...notBuiltYet(['erp_keep_purchase_orders'], 'ticked lines'),
});
