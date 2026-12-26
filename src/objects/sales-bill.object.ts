import { P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { billFields, billGroups, billLists, billObject, onPaperOf } from './money.js';

/** A bill to a customer, or a credit that takes back part of one. Posted, it writes one open item and *billed* on what it bills. */
export const SalesBill = ObjectSchema.create({
  name: 'erp_sales_bill',
  label: 'Bill to Customer',
  pluralLabel: "Bills to Customers",
  description: 'What a customer is billed for, and credits.',
  icon: 'receipt',
  ...billObject,
  // A phone shows the first three after the number.
  highlightFields: ['bill_number', 'customer', 'status', 'total', 'kind', 'bill_date', 'due_date'],
  searchableFields: ['bill_number', 'reference', 'note'],
  relatedLists: billLists('sales'),
  fieldGroups: billGroups('sales', ['reference']),
  fields: {
    bill_number: { type: 'autonumber', label: 'Number', autonumberFormat: 'SB-{000000}' },
    billing_address: { type: 'textarea', label: 'Billing Address', maxLength: 1000, inlineHelpText: 'Filled in from the customer when it is empty. It can be changed.' },
    reference: { type: 'text', label: 'Reference', maxLength: 100, inlineHelpText: "The customer's order number, for example. On an opening bill, its number in the old system." },
    // Only the mapping of src/mappings/money.mapping.ts sets these two, for the validation below and for the hook: a mapping by itself refuses no row, and an empty bill date is filled in before a
    // hook could see that.
    from_spreadsheet: { type: 'boolean', label: 'From a Spreadsheet', hidden: true },
    spreadsheet_date: { type: 'date', label: 'Bill Date in the Spreadsheet', hidden: true },
    ...billFields('sales'),
    paper_net: onPaperOf('net', 'Without Tax'),
    paper_tax: onPaperOf('tax', 'Tax'),
    paper_total: onPaperOf('total', 'Total'),
  },
  validations: [{
    name: 'erp_only_openings_from_spreadsheet',
    type: 'script',
    condition: P`record.from_spreadsheet == true && record.kind != 'opening'`,
    message: 'Only opening bills are imported. Write Opening as the Kind of every row.',
  }, {
    // A draft may wait for its number, but a row of a spreadsheet without one would be added once more each time.
    name: 'erp_number_from_spreadsheet',
    type: 'script',
    condition: P`record.from_spreadsheet == true && isBlank(record.reference)`,
    message: 'Reference is missing. It is needed in every row.',
  }],
  indexes: [{ fields: ['status', 'bill_date'] }, { fields: ['customer', 'status'] }],
});
