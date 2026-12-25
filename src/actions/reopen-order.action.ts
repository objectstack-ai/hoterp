import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { PURCHASE_ORDER, SALES_ORDER } from '../posting/drafts.js';
import { countingRequests, ORDER_BUTTON_REFUSALS, orderButtonBody, type OrderSide } from '../posting/order-buttons.js';
import { refusals } from '../posting/refusals.js';

/**
 * Rule 30: the order keeps its number, its quantities and its reservations, and nothing moves for it until it is confirmed again. A closed order is
 * live again from then on, so what was given up is open again. What Close released stays free until the next Confirm. Its lines say that it is reopened,
 * so that nobody picks them for a delivery or a receipt until then.
 */
const reopen = (side: OrderSide, capability: string) => ({
  refusals: refusals(...ORDER_BUTTON_REFUSALS),
  body: orderButtonBody(side, `
const id = pressedOn('${capability}');
return ctx.api.transaction(async () => {
  const order = await takeOwn(id, [['confirmed', 'draft'], ['closed', 'draft']], 'reopen');
  // One by one and by their numbers, as Confirm writes them.
  const writeLines = async () => {
    for (const line of await Line.find({ where: { ${side.field}: id, confirmed: true }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 1000 })) {
      const open = order.was === 'closed' && openOn(line, order);
      await Line.update({ id: line.id, reopened: true, ...(open ? { ...toBillOn({ ...line, open_quantity: fromWhole(open) }), open_quantity: fromWhole(open) } : {}) });
    }
  };
  if (order.was !== 'closed') return writeLines();
  ${countingRequests(side, 'await writeLines();')}
}, { require: true });
`),
});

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
  ...reopen(SALES_ORDER, 'erp_keep_sales_orders'),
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
  ...reopen(PURCHASE_ORDER, 'erp_keep_purchase_orders'),
});
