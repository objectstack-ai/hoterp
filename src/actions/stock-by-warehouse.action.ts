import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';

/**
 * Card 11: how much of an item is on hand, usable, reserved, free, on order and projected in each warehouse. It is worked out when the button is pressed
 * and shown as a table (`resultDialog`), because no page can work out a list in 19.0.0. How that was tried: docs/stages/02/trials.md.
 */
export const StockByWarehouse = defineAction({
  name: 'erp_stock_by_warehouse',
  label: 'Stock by Warehouse',
  objectName: 'erp_item',
  icon: 'warehouse',
  type: 'script',
  locations: ['record'],
  requiredPermissions: ['erp_see_free_stock'],
  description: 'Shows for each warehouse what is on hand, reserved, free and on order.',
  ...notBuiltYet(['erp_see_free_stock']),
});
