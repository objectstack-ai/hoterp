import { defineView } from '@objectstack/spec';

const data = { provider: 'object' as const, object: 'erp_purchase_receipt' };
const columns = [
  { field: 'receipt_number', link: true },
  { field: 'supplier' },
  { field: 'kind' },
  { field: 'status' },
  { field: 'receipt_date' },
  { field: 'warehouse' },
  { field: 'supplier_document_number' },
  { field: 'reverses' },
];
const sort = [{ field: 'receipt_number', order: 'desc' as const }];

export const PurchaseReceiptViews = defineView({
  list: { label: 'All Receipts', type: 'grid', data, columns, sort },
  listViews: {
    drafts: { label: 'Drafts', type: 'grid', data, columns, sort, filter: [{ field: 'status', operator: 'equals', value: 'draft' }] },
  },
});
