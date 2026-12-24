import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { PURCHASE_ORDER, SALES_ORDER } from '../posting/drafts.js';
import { countingRequests, ORDER_BUTTON_REFUSALS, orderButtonBody, type OrderSide } from '../posting/order-buttons.js';
import { refusals } from '../posting/refusals.js';

/** Rule 32: nothing on the order is open or reserved any more. Changes that were not confirmed stay on its lines and count at the next Confirm. */
const close = (side: OrderSide, capability: string) => ({
  refusals: refusals(...ORDER_BUTTON_REFUSALS),
  body: orderButtonBody(side, `
const id = pressedOn('${capability}');
return ctx.api.transaction(async () => {
  const order = await takeOwn(id, [['confirmed', 'closed'], ['draft', 'closed']]);
  if (!order.first_confirmed_at) refuseState({ ...order, status: 'draft' }, 'close');
  ${countingRequests(side, 'await endLines(id);')}
}, { require: true });
`),
});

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
  ...close(SALES_ORDER, 'erp_keep_sales_orders'),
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
  ...close(PURCHASE_ORDER, 'erp_keep_purchase_orders'),
});
