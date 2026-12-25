import { ObjectSchema } from '@objectstack/spec/data';
import { billTaxFields } from './money.js';

export const SalesBillTax = ObjectSchema.create({
  name: 'erp_sales_bill_tax',
  label: 'Tax on a Bill',
  pluralLabel: 'Tax on Bills',
  description: 'The tax of one rate on a bill or a credit.',
  icon: 'percent',
  sharingModel: 'controlled_by_parent',
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['tax_rate', 'percentage', 'taxed_amount', 'tax'],
  fields: {
    ...billTaxFields('sales'),
  },
  indexes: [{ fields: ['sales_bill', 'tax_rate'] }, { fields: ['tax_rate'] }],
});
