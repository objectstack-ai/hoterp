import { defineView } from '@objectstack/spec';

/** No menu opens it. The lines on a count's page take their order from it. */
export const StockCountLineViews = defineView({
  list: {
    label: 'All Lines',
    type: 'grid',
    data: { provider: 'object', object: 'erp_stock_count_line' },
    columns: [
      { field: 'stocktake', link: true },
      { field: 'line_number' },
      { field: 'item' },
      { field: 'batch' },
      { field: 'counted_quantity' },
      { field: 'counted_on' },
    ],
    sort: [{ field: 'line_number', order: 'asc' }],
  },
});
