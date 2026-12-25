import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { changePurchaseDates, changeSalesDates } from '../logic/orders/change-dates.js';
import { ORDER_BUTTON_REFUSALS } from '../posting/order-buttons.js';
import { refusals } from '../posting/refusals.js';
import { TICKED_ROWS } from './ticked.js';

const mayRefuse = refusals(...ORDER_BUTTON_REFUSALS, 'BEFORE_ORDER_DATE');

export const ChangeSalesOrderDates = defineAction({
  name: 'erp_change_sales_dates',
  label: 'Change Dates',
  objectName: 'erp_sales_order_line',
  icon: 'calendar',
  type: 'script',
  ...TICKED_ROWS,
  visible: P`record.open_quantity > 0`,
  requiredPermissions: ['erp_keep_sales_orders'],
  description: 'Only the date changes. The order stays confirmed.',
  submitText: 'Change Dates',
  params: [{ name: 'promised_on', label: 'Promised On', type: 'date', helpText: 'Leave empty to take the date away.' }],
  successMessage: 'The dates are changed.',
  refreshAfter: true,
  refusals: mayRefuse,
  handler: changeSalesDates,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});

export const ChangePurchaseOrderDates = defineAction({
  name: 'erp_change_purchase_dates',
  label: 'Change Dates',
  objectName: 'erp_purchase_order_line',
  icon: 'calendar',
  type: 'script',
  ...TICKED_ROWS,
  visible: P`record.open_quantity > 0`,
  requiredPermissions: ['erp_keep_purchase_orders'],
  description: 'Only the date changes. The order stays confirmed.',
  submitText: 'Change Dates',
  params: [{ name: 'expected_on', label: 'Expected On', type: 'date', helpText: 'Leave empty to take the date away.' }],
  successMessage: 'The dates are changed.',
  refreshAfter: true,
  refusals: mayRefuse,
  handler: changePurchaseDates,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
