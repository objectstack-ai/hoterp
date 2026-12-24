import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';

/**
 * Card 10: the list of rule 42, worked out when the button is pressed and shown as a table (`resultDialog`). On an item it lists that item, and on
 * the list *Reserved* every item. How that was tried: docs/stages/02/trials.md.
 */
const shown = {
  label: 'Reserved beyond Stock',
  icon: 'triangle-alert',
  type: 'script',
  requiredPermissions: ['erp_see_free_stock'],
  description: 'Shows where more is reserved than there is usable stock, and which orders hold it.',
} as const;

export const ReservedBeyondStock = defineAction({
  ...shown,
  name: 'erp_reserved_beyond_stock',
  objectName: 'erp_sales_order_line',
  locations: ['list'],
  requiredPermissions: [...shown.requiredPermissions],
  ...notBuiltYet(['erp_see_free_stock'], 'no record'),
});

export const ItemReservedBeyondStock = defineAction({
  ...shown,
  name: 'erp_item_reserved_beyond_stock',
  objectName: 'erp_item',
  locations: ['record'],
  requiredPermissions: [...shown.requiredPermissions],
  ...notBuiltYet(['erp_see_free_stock']),
});
