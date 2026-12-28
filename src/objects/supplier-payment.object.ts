import { ObjectSchema } from '@objectstack/spec/data';
import { paymentFields, paymentGroups, paymentLists } from './money.js';
import { POSTED_CLOSED_STATES } from './order-lines.js';

/** Money paid to a supplier, or received back from one. Its lines say what it is for; what they leave stays open. */
export const SupplierPayment = ObjectSchema.create({
  name: 'erp_supplier_payment',
  label: 'Payment Made',
  pluralLabel: 'Payments Made',
  description: 'Money that suppliers were paid, or gave back.',
  icon: 'banknote',
  color: 'pink',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'payment_number',
  stageField: false,
  pinOverview: false, // see src/pages/lines.ts
  closedStates: POSTED_CLOSED_STATES,
  // A phone shows the first three after the number, but only where a list declares no columns: a card follows the columns of its list.
  highlightFields: ['payment_number', 'supplier', 'status', 'amount', 'kind', 'payment_date', 'money_account'],
  searchableFields: ['payment_number', 'reference', 'note'],
  enable: { files: true, clone: false },
  relatedLists: paymentLists('purchase'),
  fieldGroups: paymentGroups('purchase'),
  fields: {
    payment_number: { type: 'autonumber', label: 'Number', autonumberFormat: 'SP-{000000}' },
    ...paymentFields('purchase'),
  },
  indexes: [{ fields: ['status', 'payment_date'] }, { fields: ['supplier', 'status'] }],
});
