import { ObjectSchema } from '@objectstack/spec/data';
import { paymentLineFields } from './money.js';

export const SupplierPaymentLine = ObjectSchema.create({
  name: 'erp_supplier_payment_line',
  label: 'Line of a Payment Made',
  pluralLabel: 'Lines of Payments Made',
  description: 'What part of a payment is for one bill or one order.',
  icon: 'list',
  color: 'pink',
  sharingModel: 'controlled_by_parent',
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['line_number', 'payable', 'order', 'amount', 'written_off'],
  fields: paymentLineFields('purchase'),
  indexes: [{ fields: ['supplier_payment', 'line_number'] }, { fields: ['payable'] }, { fields: ['order'] }],
});
