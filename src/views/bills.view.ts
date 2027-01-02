import { defineView } from '@objectstack/spec';
import { CORRECTS } from './corrections.js';
import { TO_APPROVE } from './payments.view.js';

/** Bills and credits of customers and of suppliers. Card 8 of stage 3 owns this file. */
const bills = (object: 'erp_sales_bill' | 'erp_purchase_bill', party: string, label: string, post: string) => {
  const data = { provider: 'object' as const, object };
  // The number, whose it is and what it comes to first: a phone shows those.
  const columns = [
    { field: 'bill_number', link: true }, { field: party }, { field: 'total' }, { field: 'status' }, { field: 'kind' }, { field: 'bill_date' }, { field: 'due_date' },
    ...(object === 'erp_purchase_bill' ? [{ field: 'supplier_bill_number' }] : [{ field: 'reference' }]),
    { field: 'corrects' }, { field: 'corrected_by' },
  ];
  const draft = { field: 'status', operator: 'equals' as const, value: 'draft' };
  const approved = object === 'erp_purchase_bill';
  // Beside the status, because a bill that is paid stays *Posted*. It is that of its open item, so it is empty on a draft, on a credit and on what nobody owes.
  const paid = { field: `${object === 'erp_purchase_bill' ? 'payable' : 'receivable'}.payment_state`, label: { en: 'Payment', 'zh-Hans': object === 'erp_purchase_bill' ? '付款状态' : '收款状态' } };
  const all = columns.flatMap((column) => (column.field === 'status' ? [column, paid] : [column]));
  const sort = [{ field: 'bill_number', order: 'desc' as const }];
  // Opening items come from an import, and are posted many at once.
  const bulkActionDefs = [{
    name: post, operation: 'custom' as const, execution: 'aggregate' as const, requiredPermissions: ['erp_enter_money'], label: 'Post', icon: 'check',
    confirmText: 'Post {{ count }} documents? A posted one can no longer be changed.',
  }];
  return defineView({
    list: { label, type: 'grid', data, columns: all, sort },
    listViews: {
      drafts: { label: 'Drafts', type: 'grid', data, columns: approved ? [...columns, { field: 'approval' }] : columns, sort, bulkActionDefs, filter: [draft] },
      ...(approved && { to_approve: { label: 'To Approve', type: 'grid' as const, data, columns: [...columns, { field: 'approval' }], sort, filter: [draft, TO_APPROVE] } }),
      corrections: { label: 'Corrections Not Posted', type: 'grid', data, columns, sort, filter: [draft, CORRECTS] },
    },
  });
};
/** No menu opens these. The lines on the page of a bill take their order from them. */
const linesOf = (object: 'erp_sales_bill' | 'erp_purchase_bill') => {
  const document = object.slice('erp_'.length);
  return defineView({
    list: {
      label: 'All Lines', type: 'grid', data: { provider: 'object', object: `${object}_line` }, sort: [{ field: 'line_number', order: 'asc' }],
      columns: [
        { field: document, link: true }, { field: 'line_number' }, { field: 'item' }, { field: 'category' }, { field: 'description' }, { field: 'quantity' }, { field: 'unit' }, { field: 'price' },
        { field: 'amount' }, { field: 'tax_rate' },
      ],
    },
  });
};
const taxesOf = (object: 'erp_sales_bill' | 'erp_purchase_bill') => defineView({
  list: {
    label: 'Tax by Rate', type: 'grid', data: { provider: 'object', object: `${object}_tax` }, sort: [{ field: 'percentage', order: 'desc' }],
    columns: [{ field: 'tax_rate', link: true }, { field: object.slice('erp_'.length) }, { field: 'percentage' }, { field: 'taxed_amount' }, { field: 'tax' }],
  },
});

export const SalesBillViews = bills('erp_sales_bill', 'customer', 'All Bills to Customers', 'erp_post_sales_bill');
export const SalesBillLineViews = linesOf('erp_sales_bill');
export const SalesBillTaxViews = taxesOf('erp_sales_bill');
export const PurchaseBillViews = bills('erp_purchase_bill', 'supplier', "All Suppliers' Bills", 'erp_post_purchase_bill');
const billLines = linesOf('erp_purchase_bill');
export const PurchaseBillLineViews = defineView({
  ...billLines,
  listViews: {
    // Rule 74. Card 13 owns this list: Accounts ask the supplier for a credit of the price only.
    credited_short: {
      label: 'Credited Short', type: 'grid', data: { provider: 'object', object: 'erp_purchase_bill_line' }, sort: [{ field: 'updated_at', order: 'desc' }],
      filter: [{ field: 'credited_short', operator: 'greater_than', value: 0 }],
      columns: [{ field: 'purchase_bill', link: true }, { field: 'item' }, { field: 'credited_short' }, { field: 'line_number' }, { field: 'quantity' }, { field: 'amount' }],
      emptyState: { title: 'Nothing is credited short', message: 'Lines of suppliers\' bills are listed here when all goods were credited, but not all of what they cost.' },
    },
  },
});
export const PurchaseBillTaxViews = taxesOf('erp_purchase_bill');
