import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';
import { TICKED_ROWS } from './ticked.js';

/** Rule 273 of docs/stages/05/design.md, for ticked operations of the lists *Outside Work*. **Card 7 of stage 5 owns this file.** */
export const OrderOutsideWork = defineAction({
  name: 'erp_order_outside_work',
  label: 'Order Outside Work',
  objectName: 'erp_work_order_operation',
  icon: 'shopping-cart',
  type: 'script',
  ...TICKED_ROWS,
  requiredPermissions: ['erp_keep_purchase_orders'],
  visible: P`has(record.service) && record.service != null && record.released == true`,
  description: 'Makes draft purchase orders of what is left to do and not on order yet, one for each supplier.',
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Makes draft purchase orders for outside operations of released work orders, one for each supplier, with what is left to do and not on order yet. A draft binds nobody until it is confirmed. When nothing is left, the answer names the purchase orders that have it.',
  },
  ...notBuiltYet(['erp_keep_purchase_orders'], 'ticked lines'),
});
