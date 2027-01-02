import { ObjectSchema } from '@objectstack/spec/data';
import { WRITTEN_BY_POSTING, baseUnit, companyAmount, inBaseUnit, itemCode, itemOf } from './costs.js';

/**
 * What every movement of goods was worth: rule 73 of docs/stages/03/design.md. All rows of one row of the stock ledger add up to its cost, and those dated through a day to its cost on that day. ⛔ Append-only: a
 * cost that changes gets the difference as a new row.
 */
export const ValueLedger = ObjectSchema.create({
  name: 'erp_value_ledger',
  label: 'Value Row',
  pluralLabel: 'Value Ledger',
  description: 'What goods cost, for every change of stock and every change of its cost.',
  icon: 'scroll-text',
  color: 'purple',
  managedBy: 'append-only',
  ...WRITTEN_BY_POSTING,
  nameField: 'source_document_number',
  highlightFields: ['value_date', 'item', 'amount', 'kind', 'expected', 'quantity', 'source_document_number'],
  searchableFields: ['source_document_number'],
  fields: {
    value_date: { type: 'date', label: 'Date', required: true, inlineHelpText: 'From this day on the amount counts.' },
    item: itemOf(),
    item_code: itemCode,
    stock_ledger: { type: 'lookup', label: 'Ledger Row', reference: 'erp_stock_ledger', required: true, deleteBehavior: 'restrict', inlineHelpText: 'The change of stock that this is the value of.' },
    ledger_date: { type: 'date', label: 'Date of the Movement', required: true },
    // By how much the quantity changes that is valued in this way. Those of one row of the stock ledger add up as its amounts do.
    quantity: inBaseUnit('Quantity', { required: true, inlineHelpText: 'How many of the goods the amount is for. Zero when only their cost changed.' }),
    unit: { ...baseUnit, required: true },
    amount: companyAmount('Amount', { required: true, requiredPermissions: ['erp_see_costs'], inlineHelpText: "In the company's own currency. Above zero for what came in." }),
    kind: {
      type: 'select',
      label: 'Kind',
      required: true,
      options: [
        { value: 'price', label: 'Price', color: 'blue' },
        { value: 'added', label: 'Added Cost', color: 'purple' },
        { value: 'average', label: 'Average', color: 'gray' },
        { value: 'converted', label: 'Converted', color: 'orange' },
        // Of what a work order made (rules 130 and 131 of docs/stages/04/design.md, and rule 292 of docs/stages/05/design.md), and what is left of an item of which work orders in a circle took the last (rule 133).
        { value: 'material', label: 'Material', color: 'green' },
        { value: 'work', label: 'Work', color: 'orange' },
        { value: 'outside', label: 'Outside Work', color: 'yellow' },
        { value: 'taken_off', label: 'Taken Off', color: 'red' },
      ],
    },
    expected: { type: 'boolean', label: 'Expected', required: true, defaultValue: false, inlineHelpText: 'Worked out before the real cost was known: until the supplier bills it, or until the work order is finished.' },
    // The document that brought the row, as in the stock ledger: a receipt, a return, a reversal, an order that was confirmed again, later a bill or a cost entry. Of the costing job the movement itself.
    // The name of the object is technical. Hidden, or its line stands on the page of whoever may not read the record that it belongs to.
    source_object: { type: 'text', label: 'Source Object', required: true, hidden: true, maxLength: 100 },
    source_record: { type: 'text', label: 'Source Record', required: true, maxLength: 100, referenceVia: 'source_object' },
    source_line: { type: 'text', label: 'Source Line', maxLength: 100 },
    source_line_number: { type: 'number', label: 'Line', scale: 0 },
    source_document_number: { type: 'text', label: 'Document', required: true, maxLength: 100 },
    posted_by: { type: 'user', label: 'Posted By', inlineHelpText: 'Empty when the scheduled job worked it out.' },
    posted_at: { type: 'datetime', label: 'Posted At', required: true },
  },
  // The last three as in the stock ledger. The kind stands in one of them because the costing job asks when anything else than an average was posted.
  indexes: [
    { fields: ['stock_ledger'] },
    { fields: ['item', 'value_date'] },
    { fields: ['source_object', 'source_record'] },
    { fields: ['value_date'] },
    { fields: ['posted_at'] },
    { fields: ['item', 'kind', 'posted_at'] },
    { fields: ['item', 'id'] },
  ],
});
