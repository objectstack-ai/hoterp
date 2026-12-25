import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { BILLED_AT_CANCEL } from '../money/supplier-bills.js';
import { PURCHASE_ORDER, SALES_ORDER } from '../posting/drafts.js';
import { countingRequests, ORDER_BUTTON_REFUSALS, orderButtonBody, type OrderSide } from '../posting/order-buttons.js';
import { refusals } from '../posting/refusals.js';

/** Rule 32: as Close, for good, and only while nothing has been delivered. What was delivered and reversed is no longer in that quantity. */
const cancel = (side: OrderSide, capability: string, reason?: 'received') => ({
  refusals: refusals(...ORDER_BUTTON_REFUSALS, 'ORDER_HAS_MOVED'),
  body: orderButtonBody(side, `
const id = pressedOn('${capability}');
return ctx.api.transaction(async () => {
  const { order_number: document } = await takeOwn(id, [['confirmed', 'cancelled'], ['draft', 'cancelled']]);
  const [moved] = await Line.find({ where: { ${side.field}: id, delivered_quantity: { $gt: 0 } }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 1 });
  if (moved) {
    const item = (await byId('erp_item', [moved.item])).get(moved.item);
    const params = { document, line: String(moved.line_number), item: item.code, delivered: inDecimals(whole(moved.delivered_quantity), Number(item.decimals)) };
    throw { code: 'ORDER_HAS_MOVED',${reason ? ` reason: '${reason}',` : ''} params };
  }${side.object === 'erp_purchase_order' ? `${BILLED_AT_CANCEL}
  await refuseReceived(id);` : ''}
  ${countingRequests(side, 'await endLines(id);')}
}, { require: true });
`),
});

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
  ...cancel(SALES_ORDER, 'erp_keep_sales_orders'),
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
  ...cancel(PURCHASE_ORDER, 'erp_keep_purchase_orders', 'received'),
});
