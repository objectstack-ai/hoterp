import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { reserveStock } from '../logic/orders/reserve-stock.js';
import { ORDER_BUTTON_REFUSALS } from '../posting/order-buttons.js';
import { refusals } from '../posting/refusals.js';

/** Sales and the stock manager. */
export const ReserveStock = defineAction({
  name: 'erp_reserve_stock',
  label: 'Reserve',
  objectName: 'erp_sales_order',
  icon: 'lock',
  type: 'script',
  order: 3,
  locations: ['record'],
  requiredPermissions: ['erp_reserve_stock'],
  visible: P`record.status == 'confirmed'`,
  description: 'Takes what is free for the open lines of this order, and from now on the rest when its turn comes.',
  successMessage: '{{ record.order_number }} has what was free.',
  refreshAfter: true,
  refusals: refusals(...ORDER_BUTTON_REFUSALS),
  handler: reserveStock,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
