import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';
import { TICKED_ROWS } from './ticked.js';

/** Rule 47 on request lines. Runs once for all ticked lines: the view *To Order* names it (`bulkActionDefs`). */
export const OrderRequested = defineAction({
  name: 'erp_order_requested',
  label: 'Order',
  objectName: 'erp_purchase_request_line',
  icon: 'shopping-cart',
  type: 'script',
  order: 1,
  ...TICKED_ROWS,
  visible: P`record.open_quantity > 0`,
  requiredPermissions: ['erp_keep_purchase_orders'],
  description: 'Makes draft purchase orders of what is still open, one for each supplier. What drafts already ask for is not ordered again.',
  submitText: 'Order',
  params: [
    { name: 'supplier', label: 'Supplier', type: 'lookup', reference: 'erp_supplier', helpText: 'Leave empty to order each item from its preferred supplier.' },
  ],
  refreshAfter: true,
  ...notBuiltYet(['erp_keep_purchase_orders'], 'ticked lines'),
});
