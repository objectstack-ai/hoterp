import { ObjectSchema } from '@objectstack/spec/data';
import { billTaxFields, onPaperOf } from './money.js';

export const SalesBillTax = ObjectSchema.create({
  name: 'erp_sales_bill_tax',
  label: 'Tax on a Bill',
  pluralLabel: 'Tax on Bills',
  description: 'The tax of one rate on a bill or a credit.',
  icon: 'percent',
  color: 'green',
  sharingModel: 'controlled_by_parent',
  ownership: 'none',
  // Everything but `delete`: the rows go with their bill, for which whoever deletes it needs the right to delete them too, and otherwise the hooks of its lines keep them.
  enable: { apiMethods: ['get', 'list', 'create', 'update', 'bulk'] },
  nameField: 'name',
  highlightFields: ['tax_rate', 'percentage', 'taxed_amount', 'tax'],
  fields: {
    ...billTaxFields('sales'),
    paper_taxed_amount: onPaperOf('taxed_amount', 'Amount Taxed', 'sales_bill'),
    paper_tax: onPaperOf('tax', 'Tax', 'sales_bill'),
  },
  indexes: [{ fields: ['sales_bill', 'tax_rate'] }, { fields: ['tax_rate'] }],
});
