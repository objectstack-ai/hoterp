import { ObjectSchema } from '@objectstack/spec/data';
import { billLineFields, billLineGroups, billLineValidations, billedBy } from './money.js';

export const SalesBillLine = ObjectSchema.create({
  name: 'erp_sales_bill_line',
  label: 'Bill Line',
  pluralLabel: 'Bill Lines',
  description: 'One item or charge on a bill or a credit.',
  icon: 'list',
  sharingModel: 'controlled_by_parent',
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['line_number', 'item', 'category', 'quantity', 'price', 'amount'],
  relatedLists: [billedBy('sales', 'Credits')],
  fieldGroups: billLineGroups('sales'),
  fields: {
    ...billLineFields('sales'),
  },
  validations: billLineValidations,
  indexes: [{ fields: ['sales_bill', 'line_number'] }, { fields: ['order_line'] }, { fields: ['movement_line'] }, { fields: ['credited_line'] }, { fields: ['tax_rate'] }],
});
