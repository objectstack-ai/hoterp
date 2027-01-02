import { defineView } from '@objectstack/spec';
import { CORRECTS } from './corrections.js';

/** Rule 95 of docs/stages/03/design.md, as of the last save of the draft. */
export const TO_APPROVE = { field: 'approval', operator: 'equals' as const, value: 'needed' };

/** Money from customers and to suppliers. Card 5 of stage 3 owns this file. */
const payments = (object: 'erp_customer_payment' | 'erp_supplier_payment', party: string, label: string) => {
  const data = { provider: 'object' as const, object };
  const columns = [
    { field: 'payment_number', link: true }, { field: party }, { field: 'amount' }, { field: 'status' }, { field: 'kind' }, { field: 'payment_date' }, { field: 'money_account' },
    { field: 'method' }, { field: 'reference' }, { field: 'corrects' }, { field: 'corrected_by' },
  ];
  const waiting = [...columns, { field: 'approval' }];
  const draft = { field: 'status', operator: 'equals' as const, value: 'draft' };
  const sort = [{ field: 'payment_number', order: 'desc' as const }];
  return defineView({
    list: { label, type: 'grid', data, columns, sort },
    listViews: {
      drafts: { label: 'Drafts', type: 'grid', data, columns: waiting, sort, filter: [draft] },
      to_approve: { label: 'To Approve', type: 'grid', data, columns: waiting, sort, filter: [draft, TO_APPROVE] },
      corrections: { label: 'Corrections Not Posted', type: 'grid', data, columns, sort, filter: [draft, CORRECTS] },
    },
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
