import { ObjectSchema } from '@objectstack/spec/data';
import { paymentLineFields } from './money.js';

export const CustomerPaymentLine = ObjectSchema.create({
  name: 'erp_customer_payment_line',
  label: 'Line of a Payment Received',
  pluralLabel: 'Lines of Payments Received',
  description: 'What part of a payment is for one bill or one order.',
  icon: 'list',
  sharingModel: 'controlled_by_parent',
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['line_number', 'receivable', 'order', 'amount', 'written_off'],
  fields: paymentLineFields('sales'),
  indexes: [{ fields: ['customer_payment', 'line_number'] }, { fields: ['receivable'] }, { fields: ['order'] }],
});
