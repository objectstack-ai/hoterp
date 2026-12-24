import { defineView } from '@objectstack/spec';

const data = { provider: 'object' as const, object: 'erp_purchase_receipt_line' };
const columns = [
  { field: 'purchase_receipt', link: true },
  { field: 'line_number' },
  { field: 'item' },
  { field: 'batch' },
  { field: 'quantity' },
  { field: 'base_quantity' },
  { field: 'order_line' },
];
const sort = [{ field: 'line_number', order: 'asc' as const }];

/** No menu opens it. The lines on the page of the document take their order from it. */
export const PurchaseReceiptLineViews = defineView({
  list: { label: 'All Lines', type: 'grid', data, columns, sort },
});
