import { defineDataset } from '@objectstack/spec/ui';

/** How many receipts, deliveries and issues there are, for the *Stock Overview*. They count documents, and add up no goods. */
const counted = (object: string, label: string, measure: string, description: string, day: { name: string; label: string; description: string }) => defineDataset({
  name: object, label, object,
  dimensions: [
    { name: 'warehouse', field: 'warehouse', type: 'lookup', label: 'Warehouse', description: 'Where the goods came in or went out.', synonyms: ['location', 'store'] },
    { name: 'status', field: 'status', type: 'string', label: 'Status', description: 'Draft, posted, reversed, or itself a reversal.', synonyms: ['state'] },
    { ...day, field: day.name, type: 'date' },
  ],
  // Counted by a field that each of them has, as in money.dataset.ts.
  measures: [{ name: measure, aggregate: 'count', field: 'warehouse', label, description }],
});
export const PurchaseReceiptDataset = counted('erp_purchase_receipt', 'Receipts', 'receipts', 'Goods from suppliers and back to them, in every state.', {
  name: 'receipt_date', label: 'Receipt Date', description: 'The day the goods came.',
});
export const DeliveryDataset = counted('erp_delivery', 'Deliveries', 'deliveries', 'Goods to customers and back from them, in every state.', {
  name: 'delivery_date', label: 'Delivery Date', description: 'The day the goods left.',
});
export const MaterialIssueDataset = counted('erp_material_issue', 'Material Issues', 'material_issues', 'Material to work orders and back from them, in every state.', {
  name: 'issue_date', label: 'Issue Date', description: 'The day the material left the warehouse.',
});
