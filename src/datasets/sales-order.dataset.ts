import { defineDataset } from '@objectstack/spec/ui';

export const SalesOrderDataset = defineDataset({
  name: 'erp_sales_order',
  label: 'Sales Orders',
  object: 'erp_sales_order',
  dimensions: [
    { name: 'customer', field: 'customer', type: 'lookup', label: 'Customer', description: 'Who ordered.', synonyms: ['client'] },
    { name: 'status', field: 'status', type: 'string', label: 'Status', description: 'Draft, confirmed, closed or cancelled.', synonyms: ['state'] },
    { name: 'order_date', field: 'order_date', type: 'date', label: 'Order Date', description: 'The day of the order.', synonyms: ['ordered on'] },
  ],
  measures: [
    // Counted by a field that each of them has: the list that a number opens shows the counted field beside the name.
    { name: 'sales_orders', aggregate: 'count', field: 'customer', label: 'Sales Orders', description: 'Orders of customers, in every state.', synonyms: ['customer orders'] },
  ],
});
