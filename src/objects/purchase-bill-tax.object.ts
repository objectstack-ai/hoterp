import { ObjectSchema } from '@objectstack/spec/data';
import { billTaxFields } from './money.js';

export const PurchaseBillTax = ObjectSchema.create({
  name: 'erp_purchase_bill_tax',
  label: "Tax on a Supplier's Bill",
  pluralLabel: "Tax on Suppliers' Bills",
  description: 'The tax of one rate on a bill or a credit.',
  icon: 'percent',
  color: 'orange',
  sharingModel: 'controlled_by_parent',
  ownership: 'none',
  // The program writes the rows, and a person only types a tax over. They go with their bill, for which whoever deletes it needs the right to delete them too, and otherwise the hooks of its lines keep them.
  enable: { apiMethods: ['get', 'list', 'update', 'bulk'] },
  nameField: 'name',
  highlightFields: ['tax_rate', 'percentage', 'taxed_amount', 'tax'],
  fields: {
    ...billTaxFields('purchase'),
    tax_typed: { type: 'boolean', label: 'Tax Typed Over', defaultValue: false, readonly: true },
  },
  indexes: [{ fields: ['purchase_bill', 'tax_rate'] }, { fields: ['tax_rate'] }],
});
