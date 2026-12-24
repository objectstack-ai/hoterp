import { defineDataset } from '@objectstack/spec/ui';

/** What was requested. Whoever may read only their own requests counts only those. */
export const PurchaseRequestLineDataset = defineDataset({
  name: 'erp_purchase_request_line',
  label: 'Lines of Purchase Requests',
  object: 'erp_purchase_request_line',
  dimensions: [
    { name: 'item', field: 'item', type: 'lookup', label: 'Item', description: 'The item that is needed. Empty while the line only describes it.', synonyms: ['product', 'article'] },
    { name: 'warehouse', field: 'warehouse', type: 'lookup', label: 'Warehouse', description: 'Where it is needed.', synonyms: ['location', 'store'] },
    { name: 'needed_by', field: 'needed_by', type: 'date', label: 'Needed By', description: 'The day by which it is needed.', synonyms: ['due'] },
  ],
  measures: [
    // By a field that each of them has, as the lines of orders.
    { name: 'request_lines', aggregate: 'count', field: 'purchase_request', label: 'Lines', description: 'Lines of purchase requests.', synonyms: ['requested lines'] },
  ],
});
