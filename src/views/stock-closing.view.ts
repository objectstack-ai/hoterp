import { defineView } from '@objectstack/spec';

export const StockClosingViews = defineView({
  list: {
    label: 'All Closings',
    type: 'grid',
    data: { provider: 'object', object: 'erp_stock_closing' },
    columns: [
      { field: 'closed_through', link: true },
      { field: 'closed_anyway' },
      { field: 'open_differences' },
      { field: 'open_corrections' },
      { field: 'note' },
      { field: 'created_by' },
      { field: 'created_at' },
    ],
    sort: [{ field: 'created_at', order: 'desc' }],
    // Of a list whose rows never change the platform says "No records can be created here", beside the button that creates one.
    emptyState: { title: 'No closings', message: 'Add a closing, and nothing more is posted through its day.' },
  },
});
