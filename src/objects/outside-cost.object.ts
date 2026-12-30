import { ObjectSchema } from '@objectstack/spec/data';
import { FOR_WHO_SEES_COSTS, WRITTEN_BY_POSTING, baseUnit, companyAmount, inBaseUnit, itemCode, itemOf } from './costs.js';

/**
 * What a supplier's work on the pieces of a work order cost: rule 291 of docs/stages/05/design.md. All rows of a receipt line that are dated through a day add up to its cost on that day, as in the value ledger. An object
 * of its own, because outside work brings no goods into stock and so has no row of the stock ledger. ⛔ Append-only: a cost that changes gets the difference as a new row.
 */
export const OutsideCost = ObjectSchema.create({
  name: 'erp_outside_cost',
  label: 'Cost of Outside Work',
  pluralLabel: 'Costs of Outside Work',
  description: 'What the work of suppliers on the pieces of work orders cost, expected until the bill comes.',
  icon: 'truck',
  color: 'teal',
  managedBy: 'append-only',
  ...WRITTEN_BY_POSTING,
  nameField: 'source_document_number',
  highlightFields: ['value_date', 'item', 'amount', 'expected', 'quantity', 'order_number', 'source_document_number'],
  searchableFields: ['order_number', 'source_document_number'],
  fields: {
    value_date: { type: 'date', label: 'Date', required: true, inlineHelpText: 'From this day on the amount counts.' },
    item: itemOf({ label: 'Service', relatedList: false }),
    item_code: itemCode,
    // Kept here too: who sees costs may not read work orders, as Accounts.
    order_number: { type: 'text', label: 'Work Order Number', required: true, maxLength: 100 },
    work_order: { type: 'lookup', label: 'Work Order', reference: 'erp_work_order', required: true, deleteBehavior: 'restrict' },
    work_order_operation: { type: 'lookup', label: 'Operation', reference: 'erp_work_order_operation', required: true, deleteBehavior: 'restrict', relatedList: false },
    receipt_line: { type: 'lookup', label: 'Receipt Line', reference: 'erp_purchase_receipt_line', required: true, deleteBehavior: 'restrict', relatedList: false },
    quantity: inBaseUnit('Quantity', { required: true, inlineHelpText: 'How many of the pieces the amount is for. Zero when only their cost changed.' }),
    unit: { ...baseUnit, required: true },
    amount: companyAmount('Amount', { ...FOR_WHO_SEES_COSTS, required: true, inlineHelpText: "In the company's own currency." }),
    expected: { type: 'boolean', label: 'Expected', required: true, defaultValue: false, inlineHelpText: 'At the price of the purchase order, because the supplier has not billed it yet.' },
    // The document that brought the row, as in the value ledger. The name of the object is technical.
    source_object: { type: 'text', label: 'Source Object', required: true, hidden: true, maxLength: 100 },
    source_record: { type: 'text', label: 'Source Record', required: true, maxLength: 100, referenceVia: 'source_object' },
    source_line: { type: 'text', label: 'Source Line', maxLength: 100 },
    source_line_number: { type: 'number', label: 'Line', scale: 0 },
    source_document_number: { type: 'text', label: 'Document', required: true, maxLength: 100 },
    posted_by: { type: 'user', label: 'Posted By', inlineHelpText: 'Empty when the scheduled job worked it out.' },
    posted_at: { type: 'datetime', label: 'Posted At', required: true },
  },
  indexes: [{ fields: ['receipt_line'] }, { fields: ['work_order', 'value_date'] }, { fields: ['value_date'] }, { fields: ['expected', 'value_date'] }],
});
