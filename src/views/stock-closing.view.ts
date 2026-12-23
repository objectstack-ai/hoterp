import { defineView } from '@objectstack/spec';

export const StockClosingViews = defineView({
  list: {
    label: 'All Closings',
    type: 'grid',
    data: { provider: 'object', object: 'erp_stock_closing' },
    columns: [
      { field: 'closed_through', link: true },
      { field: 'note' },
      { field: 'created_by' },
      { field: 'created_at' },
    ],
    sort: [{ field: 'created_at', order: 'desc' }],
  },
});
