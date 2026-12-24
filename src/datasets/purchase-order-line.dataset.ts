import { defineDataset } from '@objectstack/spec/ui';

/** What suppliers are to bring. No prices: a dataset is refused whole to whoever may not see one of its fields. */
export const PurchaseOrderLineDataset = defineDataset({
  name: 'erp_purchase_order_line',
  label: 'Lines of Purchase Orders',
  object: 'erp_purchase_order_line',
  dimensions: [
    { name: 'item', field: 'item', type: 'lookup', label: 'Item', description: 'The item that was ordered.', synonyms: ['product', 'article'] },
    { name: 'supplier', field: 'supplier', type: 'lookup', label: 'Supplier', description: 'Who brings it. Empty until the order is confirmed.', synonyms: ['vendor'] },
    { name: 'warehouse', field: 'warehouse', type: 'lookup', label: 'Warehouse', description: 'Where it is received.', synonyms: ['location', 'store'] },
    { name: 'expected_on', field: 'expected_on', type: 'date', label: 'Expected On', description: 'When the supplier brings it.', synonyms: ['delivery date', 'due'] },
  ],
  measures: [
    // Counted by a field that each of them has: the list that a number opens shows the counted field beside the name.
    { name: 'purchase_lines', aggregate: 'count', field: 'item', label: 'Lines', description: 'Lines of purchase orders.', synonyms: ['purchase order lines'] },
  ],
});
