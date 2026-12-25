import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { reopenPurchaseOrder, reopenSalesOrder } from '../logic/orders/end-order.js';
import { ORDER_BUTTON_REFUSALS } from '../posting/order-buttons.js';
import { refusals } from '../posting/refusals.js';

const mayRefuse = refusals(...ORDER_BUTTON_REFUSALS);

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
  refusals: mayRefuse,
  handler: reopenSalesOrder,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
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
  refusals: mayRefuse,
  handler: reopenPurchaseOrder,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
