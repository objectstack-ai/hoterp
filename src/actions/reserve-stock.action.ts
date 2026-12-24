import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';

/** Card 5: rule 41. Sales and the stock manager. */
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
  description: 'Takes what is free for the open lines of this order, and from now on what comes in.',
  successMessage: '{{ record.order_number }} has what was free.',
  refreshAfter: true,
  ...notBuiltYet(['erp_reserve_stock']),
});
