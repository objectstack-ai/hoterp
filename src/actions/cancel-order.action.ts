import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { cancelPurchaseOrder, cancelSalesOrder } from '../logic/orders/end-order.js';
import { ORDER_BUTTON_REFUSALS } from '../posting/order-buttons.js';
import { refusals } from '../posting/refusals.js';

const mayRefuse = refusals(...ORDER_BUTTON_REFUSALS, 'ORDER_HAS_MOVED');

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
  refusals: mayRefuse,
  handler: cancelSalesOrder,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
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
  refusals: mayRefuse,
  handler: cancelPurchaseOrder,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
