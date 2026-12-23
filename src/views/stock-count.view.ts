import { defineView } from '@objectstack/spec';

const data = { provider: 'object' as const, object: 'erp_stock_count' };
const columns = [
  { field: 'count_number', link: true },
  { field: 'warehouse' },
  { field: 'item_group' },
  { field: 'counted_at' },
  { field: 'status' },
  { field: 'created_by' },
];
const sort = [{ field: 'count_number', order: 'desc' as const }];

export const StockCountViews = defineView({
  list: { label: 'All Counts', type: 'grid', data, columns, sort },
  listViews: {
    drafts: { label: 'Waiting to Be Posted', type: 'grid', data, columns, sort, filter: [{ field: 'status', operator: 'equals', value: 'draft' }] },
  },
});
