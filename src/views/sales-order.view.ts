import { defineView } from '@objectstack/spec';

const data = { provider: 'object' as const, object: 'erp_sales_order' };
const columns = [
  { field: 'order_number', link: true },
  { field: 'customer' },
  { field: 'status' },
  { field: 'delivered' },
  { field: 'order_date' },
  { field: 'customer_order_number' },
  { field: 'warehouse' },
  { field: 'reserve_stock' },
  { field: 'total' },
];
// Orders that were brought over from another program are confirmed many at once.
const bulkActionDefs = [{
  name: 'erp_confirm_sales_orders', operation: 'custom' as const, execution: 'aggregate' as const, label: 'Confirm', icon: 'check',
  confirmText: 'Confirm {{ count }} orders? The one promised earliest takes its stock first. To change an order afterwards, reopen it.',
}];
const sort = [{ field: 'order_number', order: 'desc' as const }];

export const SalesOrderViews = defineView({
  list: { label: 'All Sales Orders', type: 'grid', data, columns, sort, bulkActionDefs },
  listViews: {
    confirmed: { label: 'Confirmed', type: 'grid', data, columns, sort, filter: [{ field: 'status', operator: 'equals', value: 'confirmed' }] },
    drafts: { label: 'Drafts', type: 'grid', data, columns, sort, bulkActionDefs, filter: [{ field: 'status', operator: 'equals', value: 'draft' }] },
  },
});
