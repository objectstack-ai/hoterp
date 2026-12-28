import { F } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { paymentLineFields } from './money.js';

export const CustomerPaymentLine = ObjectSchema.create({
  name: 'erp_customer_payment_line',
  label: 'Line of a Payment Received',
  pluralLabel: 'Lines of Payments Received',
  description: 'What part of a payment is for one bill or one order.',
  icon: 'list',
  color: 'teal',
  sharingModel: 'controlled_by_parent',
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['line_number', 'receivable', 'order', 'amount', 'written_off'],
  fields: {
    ...paymentLineFields('sales'),
    // For the receipt only, as `onPaperOf`: a credit or an earlier payment that is used counts against what is paid with it.
    paper_document: {
      type: 'formula', label: 'For', returnType: 'text', hidden: true, expression: F`record.receivable.?source_document_number.orValue(record.order.?order_number.orValue(null))`,
    },
    paper_amount: {
      type: 'formula', label: 'Amount', returnType: 'currency', hidden: true, currencyConfig: { currencyMode: 'record', currencyField: 'customer_payment.currency' },
      expression: F`record.receivable.?amount.orValue(0.0) < 0.0 ? 0.0 - record.amount : record.amount`,
    },
  },
  indexes: [{ fields: ['customer_payment', 'line_number'] }, { fields: ['receivable'] }, { fields: ['order'] }],
});
