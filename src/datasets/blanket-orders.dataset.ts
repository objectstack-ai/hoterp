import { defineDataset } from '@objectstack/spec/ui';

/** For the tiles *Blanket Orders Being Changed* on the overviews of Sales and Purchasing. */
const period = [
  { name: 'status', field: 'status', type: 'string' as const, label: 'Status', description: 'Draft, confirmed, closed or cancelled.', synonyms: ['state'] },
  { name: 'valid_through', field: 'valid_through', type: 'date' as const, label: 'Through', description: 'The last order date it holds for.', synonyms: ['ends on', 'expires on'] },
];
export const BlanketSalesOrderDataset = defineDataset({
  name: 'erp_blanket_sales_order',
  label: 'Blanket Sales Orders',
  object: 'erp_blanket_sales_order',
  dimensions: [{ name: 'customer', field: 'customer', type: 'lookup', label: 'Customer', description: 'With whom it is agreed.', synonyms: ['client'] }, ...period],
  // Counted by a field that each of them has: the list that a number opens shows the counted field beside the name.
  measures: [{ name: 'blanket_sales_orders', aggregate: 'count', field: 'customer', label: 'Blanket Sales Orders', description: 'Blanket orders of customers, in every state.', synonyms: ['framework agreements with customers'] }],
});
export const BlanketPurchaseOrderDataset = defineDataset({
  name: 'erp_blanket_purchase_order',
  label: 'Blanket Purchase Orders',
  object: 'erp_blanket_purchase_order',
  dimensions: [{ name: 'supplier', field: 'supplier', type: 'lookup', label: 'Supplier', description: 'With whom it is agreed.', synonyms: ['vendor'] }, ...period],
  measures: [{ name: 'blanket_purchase_orders', aggregate: 'count', field: 'supplier', label: 'Blanket Purchase Orders', description: 'Blanket orders with suppliers, in every state.', synonyms: ['framework agreements with suppliers'] }],
});
