import { defineView } from '@objectstack/spec';

const data = { provider: 'object' as const, object: 'erp_purchase_order' };
const columns = [
  { field: 'order_number', link: true },
  { field: 'supplier' },
  { field: 'status' },
  { field: 'delivered' },
  { field: 'order_date' },
  { field: 'warehouse' },
  { field: 'total' },
];
const sort = [{ field: 'order_number', order: 'desc' as const }];

export const PurchaseOrderViews = defineView({
  list: { label: 'All Purchase Orders', type: 'grid', data, columns, sort },
  listViews: {
    confirmed: { label: 'Confirmed', type: 'grid', data, columns, sort, filter: [{ field: 'status', operator: 'equals', value: 'confirmed' }] },
    drafts: { label: 'Drafts', type: 'grid', data, columns, sort, filter: [{ field: 'status', operator: 'equals', value: 'draft' }] },
  },
});
