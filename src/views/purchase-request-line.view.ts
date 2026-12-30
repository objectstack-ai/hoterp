import { defineView } from '@objectstack/spec';
import { DELETE_TICKED } from './buttons-of-all.js';

const data = { provider: 'object' as const, object: 'erp_purchase_request_line' };
// The request, the item and how much first: a phone shows those.
const columns = [
  { field: 'purchase_request', link: true },
  { field: 'item' },
  { field: 'open_quantity' },
  { field: 'needed_by' },
  { field: 'warehouse' },
  { field: 'description' },
];

const bulkActionDefs = [{ name: 'erp_order_requested', operation: 'custom' as const, execution: 'aggregate' as const, requiredPermissions: ['erp_keep_purchase_orders'], label: 'Order', icon: 'shopping-cart' }];

/** *To Order*: what is open on submitted requests, what is needed first on top and lines without a date last. *Order* runs once for all ticked lines. */
export const PurchaseRequestLineViews = defineView({
  // No menu opens this one. The lines on a request's page take their order from it.
  list: { label: 'All Lines', type: 'grid', data, columns, sort: [{ field: 'line_number', order: 'asc' }], bulkActionDefs: [...bulkActionDefs, DELETE_TICKED] },
  listViews: {
    to_order: {
      label: 'To Order',
      type: 'grid',
      data,
      columns,
      filter: [{ field: 'open_quantity', operator: 'greater_than', value: 0 }],
      userFilters: { element: 'dropdown', fields: [{ field: 'item' }, { field: 'warehouse' }, { field: 'needed_by', type: 'date-range' }] },
      sort: [{ field: 'needed_by', order: 'asc' }],
      userActions: { editInline: false },
      bulkActionDefs,
    },
  },
});
