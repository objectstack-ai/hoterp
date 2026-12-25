import { defineView } from '@objectstack/spec';

/** Money from customers and to suppliers. Card 5 of stage 3 owns this file. */
const payments = (object: 'erp_customer_payment' | 'erp_supplier_payment', party: string, label: string) => {
  const data = { provider: 'object' as const, object };
  const columns = [
    { field: 'payment_number', link: true }, { field: party }, { field: 'amount' }, { field: 'status' }, { field: 'kind' }, { field: 'payment_date' }, { field: 'money_account' },
    { field: 'method' }, { field: 'reference' },
  ];
  const sort = [{ field: 'payment_number', order: 'desc' as const }];
  return defineView({
    list: { label, type: 'grid', data, columns, sort },
    listViews: { drafts: { label: 'Drafts', type: 'grid', data, columns, sort, filter: [{ field: 'status', operator: 'equals', value: 'draft' }] } },
  });
};
/** No menu opens these. The lines on the page of a payment take their order from them. */
const linesOf = (object: 'erp_customer_payment' | 'erp_supplier_payment', item: string) => defineView({
  list: {
    label: 'All Lines', type: 'grid', data: { provider: 'object', object: `${object}_line` }, sort: [{ field: 'line_number', order: 'asc' }],
    columns: [
      { field: object.slice('erp_'.length), link: true }, { field: 'line_number' }, { field: item }, { field: 'order' }, { field: 'amount' }, { field: 'written_off' }, { field: 'write_off_reason' },
    ],
  },
});

export const CustomerPaymentViews = payments('erp_customer_payment', 'customer', 'All Payments Received');
export const CustomerPaymentLineViews = linesOf('erp_customer_payment', 'receivable');
export const SupplierPaymentViews = payments('erp_supplier_payment', 'supplier', 'All Payments Made');
export const SupplierPaymentLineViews = linesOf('erp_supplier_payment', 'payable');
