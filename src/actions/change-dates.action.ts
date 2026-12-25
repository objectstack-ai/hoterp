import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { PURCHASE_ORDER, SALES_ORDER } from '../posting/drafts.js';
import { ORDER_BUTTON_REFUSALS, orderButtonBody, type OrderSide } from '../posting/order-buttons.js';
import { refusals } from '../posting/refusals.js';
import { TICKED, TICKED_ROWS } from './ticked.js';

/**
 * Rule 30: the one change that a confirmed order takes. Either the lines of all orders get the date or none does. It runs once for all ticked
 * lines: the views of the lines name it (`bulkActionDefs`).
 */
const changeDates = (side: OrderSide, capability: string, field: 'promised_on' | 'expected_on') => ({
  refusals: refusals(...ORDER_BUTTON_REFUSALS, 'BEFORE_ORDER_DATE'),
  body: orderButtonBody(side, `${TICKED}
mayPressOn(ticked, '${capability}');
const date = input.${field} ? String(input.${field}).slice(0, 10) : null;
return ctx.api.transaction(async () => {
  const lines = await takeTicked(ticked, ['confirmed'], 'dates');
  for (const { item, line_number, order } of lines) {
    const order_date = String(order.order_date).slice(0, 10);
    if (!date || date >= order_date) continue;
    const { code } = (await byId('erp_item', [item])).get(item);
    throw { code: 'BEFORE_ORDER_DATE',${field === 'promised_on' ? " reason: 'promised'," : ''} params: { line: String(line_number), item: code, date, order_date } };
  }
${side.object === 'erp_purchase_order' ? `  // Rule 278 of docs/stages/05/design.md: *expected on* of the outside operations that these lines name.
  const outside = await takeOutside([...new Set(lines.map(({ order }) => order.id))]);
` : ''}  for (const { id } of lines) await Line.update({ id, ${field}: date });${side.object === 'erp_purchase_order' ? `
  await writeOnOrder(outside);` : ''}
}, { require: true });
`),
});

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
  ...changeDates(SALES_ORDER, 'erp_keep_sales_orders', 'promised_on'),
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
  ...changeDates(PURCHASE_ORDER, 'erp_keep_purchase_orders', 'expected_on'),
});
