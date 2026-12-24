import { defineDataset } from '@objectstack/spec/ui';

export const PurchaseOrderDataset = defineDataset({
  name: 'erp_purchase_order',
  label: 'Purchase Orders',
  object: 'erp_purchase_order',
  dimensions: [
    { name: 'supplier', field: 'supplier', type: 'lookup', label: 'Supplier', description: 'Who the order went to.', synonyms: ['vendor'] },
    { name: 'status', field: 'status', type: 'string', label: 'Status', description: 'Draft, confirmed, closed or cancelled.', synonyms: ['state'] },
    { name: 'order_date', field: 'order_date', type: 'date', label: 'Order Date', description: 'The day of the order.', synonyms: ['ordered on'] },
  ],
  measures: [{ name: 'purchase_orders', aggregate: 'count', label: 'Purchase Orders', description: 'Orders to suppliers, in every state.', synonyms: ['supplier orders'] }],
});
