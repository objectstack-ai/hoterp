import { defineAction } from '@objectstack/spec/ui';
import { copyPurchaseOrder, copySalesOrder } from '../logic/orders/copy-order.js';
import { COPIED_REFUSALS } from '../outside/ordering.js';
import { ORDER_BUTTON_REFUSALS } from '../posting/order-buttons.js';
import { refusals } from '../posting/refusals.js';

const mayRefuse = refusals(...ORDER_BUTTON_REFUSALS);
const mayRefusePurchase = refusals(...ORDER_BUTTON_REFUSALS, ...COPIED_REFUSALS);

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
  refusals: mayRefuse,
  handler: copySalesOrder,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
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
  outcomeMessages: {
    without_outside_work: '{{ result.order_number }} is a new draft without the lines for outside work: {{ result.left_out }}. Order Outside Work on the work orders orders that.',
  },
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_purchase_order/record/${result.id}' },
  refusals: mayRefusePurchase,
  handler: copyPurchaseOrder,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
