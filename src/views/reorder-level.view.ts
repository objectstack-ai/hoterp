import { defineView } from '@objectstack/spec';

const data = { provider: 'object' as const, object: 'erp_reorder_level' };
const columns = [
  { field: 'item', link: true },
  { field: 'item_code' },
  { field: 'warehouse' },
  { field: 'usable_quantity' },
  { field: 'projected_quantity' },
  { field: 'suggested_quantity' }, // the last one that a phone shows
  { field: 'held_quantity' },
  { field: 'minimum' },
  { field: 'target' },
  { field: 'checked_at' },
];

/** Rule 47. It runs once for all ticked levels. */
const ORDER = { name: 'erp_order_low_stock', operation: 'custom' as const, execution: 'aggregate' as const, requiredPermissions: ['erp_keep_purchase_orders'], label: 'Order', icon: 'shopping-cart' };
/** Rule 49. */
const REQUEST = { name: 'erp_request_low_stock', operation: 'custom' as const, execution: 'aggregate' as const, label: 'Request', icon: 'hand-helping' };
/** Rule 128 of docs/stages/04/design.md. */
const MAKE = { name: 'erp_make_low_stock', operation: 'custom' as const, execution: 'aggregate' as const, requiredPermissions: ['erp_keep_work_orders'], label: 'Make', icon: 'factory' };

export const ReorderLevelViews = defineView({
  list: {
    label: 'All Levels',
    type: 'grid',
    data,
    columns,
    sort: [{ field: 'item_code', order: 'asc' }],
    bulkActionDefs: [ORDER, REQUEST, MAKE, { name: 'delete', operation: 'delete', label: 'Delete', icon: 'trash-2', confirmText: 'Delete {{ count }} reorder levels?' }],
  },
  listViews: {
    running_low: {
      label: 'Running Low',
      type: 'grid',
      data,
      columns: columns.filter(({ field }) => field !== 'target' && field !== 'item_code'), // the suggestion says how much; without them the list fits a laptop
      filter: [{ field: 'is_low', operator: 'equals', value: true }],
      sort: [{ field: 'suggested_quantity', order: 'desc' }],
      userActions: { editInline: false },
      bulkActionDefs: [ORDER, REQUEST, MAKE],
    },
  },
});
