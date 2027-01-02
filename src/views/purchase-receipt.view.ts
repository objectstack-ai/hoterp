import { defineView } from '@objectstack/spec';
import { CORRECTS } from './corrections.js';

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
  { field: 'corrects' },
  { field: 'corrected_by' },
];
// Rule 69 of docs/stages/03/design.md: one paper of a supplier for several receipts.
const bulkActionDefs = [{ name: 'erp_bill_receipts', operation: 'custom' as const, execution: 'aggregate' as const, requiredPermissions: ['erp_enter_money'], label: 'Bill', icon: 'receipt' }];
const sort = [{ field: 'receipt_number', order: 'desc' as const }];

export const PurchaseReceiptViews = defineView({
  list: { label: 'All Receipts', type: 'grid', data, columns, sort, bulkActionDefs },
  listViews: {
    drafts: { label: 'Drafts', type: 'grid', data, columns, sort, filter: [{ field: 'status', operator: 'equals', value: 'draft' }] },
    corrections: { label: 'Corrections Not Posted', type: 'grid', data, columns, sort, filter: [{ field: 'status', operator: 'equals', value: 'draft' }, CORRECTS] },
  },
});
