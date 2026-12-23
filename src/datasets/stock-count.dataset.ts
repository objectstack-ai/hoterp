import { defineDataset } from '@objectstack/spec/ui';

export const StockCountDataset = defineDataset({
  name: 'erp_stock_count',
  label: 'Stock Counts',
  object: 'erp_stock_count',
  dimensions: [
    { name: 'warehouse', field: 'warehouse', type: 'lookup', label: 'Warehouse', description: 'Where it is kept.', synonyms: ['location', 'store'] },
    { name: 'status', field: 'status', type: 'string', label: 'Status', description: 'Draft or posted.', synonyms: ['state'] },
  ],
  measures: [
    { name: 'counts', aggregate: 'count', label: 'Counts', description: 'Counts of a warehouse.', synonyms: ['stocktakes'] },
  ],
});
