import { ObjectSchema } from '@objectstack/spec/data';
import { paymentFields, paymentGroups, paymentLists } from './money.js';
import { POSTED_CLOSED_STATES } from './order-lines.js';

/** Money received from a customer, or paid back to one. Its lines say what it is for; what they leave stays open. */
export const CustomerPayment = ObjectSchema.create({
  name: 'erp_customer_payment',
  label: 'Payment Received',
  pluralLabel: 'Payments Received',
  description: 'Money that customers paid, or got back.',
  icon: 'hand-coins',
  color: 'teal',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'payment_number',
  stageField: false,
  pinOverview: false, // see src/pages/lines.ts
  closedStates: POSTED_CLOSED_STATES,
  // A phone shows the first three after the number, but only where a list declares no columns: a card follows the columns of its list.
  highlightFields: ['payment_number', 'customer', 'status', 'amount', 'kind', 'payment_date', 'money_account'],
  searchableFields: ['payment_number', 'reference', 'note'],
  enable: { files: true, clone: false },
  relatedLists: paymentLists('sales'),
  fieldGroups: paymentGroups('sales'),
  fields: {
    payment_number: { type: 'autonumber', label: 'Number', autonumberFormat: 'CP-{000000}' },
    ...paymentFields('sales'),
  },
  indexes: [{ fields: ['status', 'payment_date'] }, { fields: ['customer', 'status'] }],
});
