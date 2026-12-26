import { P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { amountIn, billFields, billGroups, billLists, billObject, billValidations, fromSpreadsheet } from './money.js';

/** A bill or a credit from a supplier, entered from the paper. Posted, it writes one open item and *billed* on what it bills. */
export const PurchaseBill = ObjectSchema.create({
  name: 'erp_purchase_bill',
  label: "Supplier's Bill",
  pluralLabel: "Suppliers' Bills",
  description: 'What a supplier bills, and credits.',
  icon: 'receipt-text',
  ...billObject,
  // A phone shows the first three after the number.
  highlightFields: ['bill_number', 'supplier', 'status', 'total', 'kind', 'bill_date', 'due_date'],
  searchableFields: ['bill_number', 'supplier_bill_number', 'note'],
  relatedLists: billLists('purchase'),
  fieldGroups: billGroups('purchase', ['supplier_bill_number'], ['total_on_paper', 'difference_accepted_by', 'difference_accepted_at']),
  fields: {
    bill_number: { type: 'autonumber', label: 'Number', autonumberFormat: 'PB-{000000}' },
    supplier_bill_number: {
      type: 'text', label: 'Their Bill Number', maxLength: 100, inlineHelpText: "The number on the supplier's paper. The same number is posted only once for a supplier.",
    },
    total_on_paper: amountIn('currency', 'Total on the Paper', { inlineHelpText: 'With tax. The bill is posted only when its own total is the same.' }),
    // Rule 71. Any change of the bill empties both. The third says what they hold for.
    difference_accepted_by: { type: 'user', label: 'Difference Accepted By', readonly: true },
    difference_accepted_at: { type: 'datetime', label: 'Difference Accepted At', readonly: true },
    accepted_differences: { type: 'json', label: 'Accepted Differences', readonly: true, hidden: true },
    ...fromSpreadsheet,
    ...billFields('purchase'),
  },
  // A draft may wait for its number, but a row of a spreadsheet without one would be added once more each time.
  validations: [...billValidations, {
    name: 'erp_number_from_spreadsheet', type: 'script' as const, condition: P`record.from_spreadsheet == true && isBlank(record.supplier_bill_number)`,
    message: 'Their Bill Number is missing. It is needed in every row.',
  }],
  indexes: [{ fields: ['status', 'bill_date'] }, { fields: ['supplier', 'status'] }, { fields: ['supplier', 'supplier_bill_number'] }],
});
