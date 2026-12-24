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
const sort = [{ field: 'order_number', order: 'desc' as const }];

export const SalesOrderViews = defineView({
  list: { label: 'All Sales Orders', type: 'grid', data, columns, sort },
  listViews: {
    confirmed: { label: 'Confirmed', type: 'grid', data, columns, sort, filter: [{ field: 'status', operator: 'equals', value: 'confirmed' }] },
    drafts: { label: 'Drafts', type: 'grid', data, columns, sort, filter: [{ field: 'status', operator: 'equals', value: 'draft' }] },
  },
});
