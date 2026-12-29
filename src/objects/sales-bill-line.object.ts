import { ObjectSchema } from '@objectstack/spec/data';
import { MADE_ON_ITS_DOCUMENT } from './lines.js';
import { billLineFields, billLineGroups, billLineValidations, billedBy, onPaperOf } from './money.js';

export const SalesBillLine = ObjectSchema.create({
  name: 'erp_sales_bill_line',
  label: 'Bill Line',
  pluralLabel: 'Bill Lines',
  description: 'One item or charge on a bill or a credit.',
  icon: 'list',
  color: 'green',
  sharingModel: 'controlled_by_parent',
  ...MADE_ON_ITS_DOCUMENT,
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['line_number', 'item', 'category', 'quantity', 'price', 'amount'],
  relatedLists: [billedBy('sales', 'Credits')],
  fieldGroups: billLineGroups('sales'),
  fields: {
    ...billLineFields('sales'),
    paper_amount: onPaperOf('amount', 'Amount', 'sales_bill'),
  },
  validations: billLineValidations,
  indexes: [{ fields: ['sales_bill', 'line_number'] }, { fields: ['order_line'] }, { fields: ['sales_order'] }, { fields: ['movement_line'] }, { fields: ['credited_line'] }, { fields: ['tax_rate'] }],
});
