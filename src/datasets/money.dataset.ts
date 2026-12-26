import { defineDataset } from '@objectstack/spec/ui';

/**
 * Bills, payments and what is open, for the overview of Accounts. They count and add up no amounts: currencies are never added up (rule 83 of docs/stages/03/design.md). Card 8 of stage 3 owns
 * this file.
 */
type Dimension = { name: string; label: string; description: string; type: 'string' | 'date' | 'lookup' };
const counted = (object: string, label: string, party: 'customer' | 'supplier', measure: string, description: string, more: Dimension[], include?: string[]) => defineDataset({
  name: object,
  label,
  object,
  ...(include ? { include } : {}),
  dimensions: [
    { name: party, field: party, type: 'lookup', label: party === 'customer' ? 'Customer' : 'Supplier', description: 'Whose it is.' },
    ...more.map((dimension) => ({ ...dimension, field: dimension.name })),
  ],
  measures: [
    // Counted by a field that each of them has: the list that a number opens shows the counted field beside the name.
    { name: measure, aggregate: 'count', field: party, label, description },
  ],
});
const kind = (description: string): Dimension => ({ name: 'kind', label: 'Kind', type: 'string', description });
const status: Dimension = { name: 'status', label: 'Status', type: 'string', description: 'Draft, posted, reversed, or itself a reversal.' };
const day = (name: string, label: string, description: string): Dimension => ({ name, label, type: 'date', description });
const currency: Dimension = { name: 'currency', label: 'Currency', type: 'string', description: 'The currency it is in.' };
const OPEN = 'A bill, a credit, an opening amount, a payment, a deposit or a reversal.';
const due = day('due_date', 'Due Date', 'When it is to be paid.');

export const SalesBillDataset = counted('erp_sales_bill', 'Bills to Customers', 'customer', 'sales_bills', 'Bills and credits, in every state.', [
  status, kind('A bill, a credit, an opening amount, or something settled outside.'), day('bill_date', 'Bill Date', 'The date of the bill.'),
]);
export const PurchaseBillDataset = counted('erp_purchase_bill', "Suppliers' Bills", 'supplier', 'purchase_bills', 'Bills and credits, in every state.', [
  status, kind('A bill, a credit, an opening amount, or something settled outside.'), day('bill_date', 'Bill Date', 'The date of the bill.'),
]);
export const CustomerPaymentDataset = counted('erp_customer_payment', 'Payments Received', 'customer', 'customer_payments', 'Money from customers and back to them, in every state.', [
  status, kind('Received, or paid back.'), day('payment_date', 'Date', 'The day the money moved.'),
]);
export const SupplierPaymentDataset = counted('erp_supplier_payment', 'Payments Made', 'supplier', 'supplier_payments', 'Money to suppliers and back from them, in every state.', [
  status, kind('Paid, or received back.'), day('payment_date', 'Date', 'The day the money moved.'),
]);
export const ReceivableDataset = counted('erp_receivable', 'Receivables', 'customer', 'receivables', 'What customers owe or are owed, one for each bill, credit and payment.', [kind(OPEN), due, currency], ['order']);
export const PayableDataset = counted('erp_payable', 'Payables', 'supplier', 'payables', 'What is owed to suppliers or by them, one for each bill, credit and payment.', [kind(OPEN), due, currency], ['order']);
