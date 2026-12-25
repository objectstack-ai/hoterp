import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { closePurchaseOrder, closeSalesOrder } from '../logic/orders/end-order.js';
import { ORDER_BUTTON_REFUSALS } from '../posting/order-buttons.js';
import { refusals } from '../posting/refusals.js';

const mayRefuse = refusals(...ORDER_BUTTON_REFUSALS);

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
  refusals: mayRefuse,
  handler: closeSalesOrder,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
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
  refusals: mayRefuse,
  handler: closePurchaseOrder,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
