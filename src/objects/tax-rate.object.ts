import { ObjectSchema } from '@objectstack/spec/data';

/**
 * A percentage that is chosen by hand on a line. The percentage and *Counts as Cost* cannot change once something that is posted or confirmed uses the rate: then a new percentage
 * is a new rate. Card 2 writes that check into `src/hooks/tax-rate.hook.ts`.
 */
export const TaxRate = ObjectSchema.create({
  name: 'erp_tax_rate',
  label: 'Tax Rate',
  pluralLabel: 'Tax Rates',
  description: 'The percentages that lines of orders and bills are taxed with.',
  icon: 'percent',
  color: 'purple',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['name', 'percentage', 'counts_as_cost', 'active'],
  fields: {
    name: { type: 'text', label: 'Name', required: true, unique: 'organization', maxLength: 100 },
    percentage: {
      type: 'number', label: 'Percentage', required: true, precision: 6, scale: 3, min: 0, max: 100,
      inlineHelpText: '20 for 20 percent, 0 for a customer who pays no tax. It cannot change once a posted bill or a confirmed order uses the rate: make a new rate then.',
    },
    counts_as_cost: { type: 'boolean', label: 'Counts as Cost', defaultValue: false, inlineHelpText: 'For tax that the company does not get back. On what is bought it is then part of the cost.' },
    accounting_code: { type: 'text', label: 'Code in the Accounting Software', maxLength: 50 },
    active: { type: 'boolean', label: 'Active', defaultValue: true },
  },
});
