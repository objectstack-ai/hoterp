import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';
import { TICKED_ROWS } from './ticked.js';

/** Card 5: rule 30. Runs once for all ticked lines: the views of the lines name it (`bulkActionDefs`). */
export const ChangeSalesOrderDates = defineAction({
  name: 'erp_change_sales_dates',
  label: 'Change Dates',
  objectName: 'erp_sales_order_line',
  icon: 'calendar',
  type: 'script',
  ...TICKED_ROWS,
  requiredPermissions: ['erp_keep_sales_orders'],
  visible: P`record.open_quantity > 0`,
  description: 'Sets the date of the ticked lines of confirmed orders.',
  params: [{ name: 'promised_on', label: 'Promised On', type: 'date', helpText: 'Leave empty to take the date away.' }],
  successMessage: 'The dates are changed.',
  refreshAfter: true,
  ...notBuiltYet(['erp_keep_sales_orders'], 'ticked lines'),
});

export const ChangePurchaseOrderDates = defineAction({
  name: 'erp_change_purchase_dates',
  label: 'Change Dates',
  objectName: 'erp_purchase_order_line',
  icon: 'calendar',
  type: 'script',
  ...TICKED_ROWS,
  requiredPermissions: ['erp_keep_purchase_orders'],
  visible: P`record.open_quantity > 0`,
  description: 'Sets the date of the ticked lines of confirmed orders.',
  params: [{ name: 'expected_on', label: 'Expected On', type: 'date', helpText: 'Leave empty to take the date away.' }],
  successMessage: 'The dates are changed.',
  refreshAfter: true,
  ...notBuiltYet(['erp_keep_purchase_orders'], 'ticked lines'),
});
