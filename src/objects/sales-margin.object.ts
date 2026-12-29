import { F } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { WRITTEN_BY_POSTING, baseUnit, companyAmount, inBaseUnit, itemCode, itemOf } from './costs.js';

/**
 * What was earned on each line of a bill to a customer: rule 82 of docs/stages/03/design.md. Not a ledger: a cost that changes later changes the row. A bill that was reversed keeps its rows, and its reversal has
 * the opposite ones.
 */
export const SalesMargin = ObjectSchema.create({
  name: 'erp_sales_margin',
  label: 'Margin',
  pluralLabel: 'Margins',
  description: 'What was earned on every line that customers were billed.',
  icon: 'trending-up',
  color: 'green',
  managedBy: 'engine-owned',
  ...WRITTEN_BY_POSTING,
  // The bill and the line: many are of one day. A formula cannot say it, because it reads through one record and the number stands on the second.
  nameField: 'sales_bill_line',
  highlightFields: ['customer', 'item', 'cost_missing', 'margin', 'margin_date', 'amount', 'cost'],
  fields: {
    margin_date: { type: 'date', label: 'Date', required: true },
    sales_bill_line: { type: 'lookup', label: 'Line of the Bill', reference: 'erp_sales_bill_line', required: true, deleteBehavior: 'restrict' },
    customer: { type: 'lookup', label: 'Customer', reference: 'erp_customer', required: true, deleteBehavior: 'restrict', descriptionField: 'code' },
    item: itemOf({ required: false }), // freight has none
    item_code: { ...itemCode, expression: F`record.?item.?code.orValue(null)` },
    // As it was when this was worked out, so that a report can add up by it.
    item_group: { type: 'lookup', label: 'Group', reference: 'erp_item_group', deleteBehavior: 'restrict', relatedList: false },
    quantity: inBaseUnit('Quantity'),
    unit: baseUnit,
    amount: companyAmount('Amount', { required: true, inlineHelpText: 'Without tax.' }),
    cost: companyAmount('Cost', { requiredPermissions: ['erp_see_costs'] }),
    margin: companyAmount('Margin', { requiredPermissions: ['erp_see_costs'], inlineHelpText: 'Empty while the cost is missing.' }),
    cost_missing: { type: 'boolean', label: 'Cost Missing', defaultValue: false },
    // When the bill was posted: the costing job goes on from the newest.
    posted_at: { type: 'datetime', label: 'Posted At', required: true, hidden: true },
  },
  indexes: [{ fields: ['sales_bill_line'], unique: 'organization' }, { fields: ['margin_date'] }, { fields: ['customer', 'margin_date'] }, { fields: ['item', 'margin_date'] }, { fields: ['posted_at'] }],
});
