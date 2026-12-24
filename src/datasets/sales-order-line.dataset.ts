import { defineDataset } from '@objectstack/spec/ui';

/** What customers wait for. No prices: a dataset is refused whole to whoever may not see one of its fields. */
export const SalesOrderLineDataset = defineDataset({
  name: 'erp_sales_order_line',
  label: 'Lines of Sales Orders',
  object: 'erp_sales_order_line',
  include: ['sales_order'],
  dimensions: [
    { name: 'item', field: 'item', type: 'lookup', label: 'Item', description: 'The item that was ordered.', synonyms: ['product', 'article'] },
    { name: 'customer', field: 'customer', type: 'lookup', label: 'Customer', description: 'Who ordered it. Empty until the order is confirmed.', synonyms: ['client'] },
    { name: 'warehouse', field: 'warehouse', type: 'lookup', label: 'Warehouse', description: 'From where it is delivered.', synonyms: ['location', 'store'] },
    { name: 'promised_on', field: 'promised_on', type: 'date', label: 'Promised On', description: 'When the customer was told it comes.', synonyms: ['delivery date', 'due'] },
    { name: 'reserve_stock', field: 'sales_order.reserve_stock', type: 'string', label: 'Reserve Stock', description: 'Whether the order takes stock when it is confirmed or by hand.' },
  ],
  measures: [
    // Counted by a field that each of them has: the list that a number opens shows the counted field beside the name.
    { name: 'sales_lines', aggregate: 'count', field: 'item', label: 'Lines', description: 'Lines of sales orders.', synonyms: ['sales order lines'] },
  ],
});
