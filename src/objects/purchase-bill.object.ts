import { P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { APPROVAL, amountIn, approval, billFields, billGroups, billLists, billObject, billValidations, fromSpreadsheet } from './money.js';

/** A bill or a credit from a supplier, entered from the paper. Posted, it writes one open item and *billed* on what it bills. */
export const PurchaseBill = ObjectSchema.create({
  name: 'erp_purchase_bill',
  label: "Supplier's Bill",
  pluralLabel: "Suppliers' Bills",
  description: 'What a supplier bills, and credits.',
  icon: 'receipt-text',
  color: 'orange',
  ...billObject,
  // A phone shows the first three after the number, but only where a list declares no columns: a card follows the columns of its list.
  highlightFields: ['bill_number', 'supplier', 'status', 'total', 'kind', 'bill_date', 'due_date'],
  searchableFields: ['bill_number', 'supplier_bill_number', 'note'],
  relatedLists: billLists('purchase'),
  fieldGroups: billGroups('purchase', ['supplier_bill_number'], ['total_on_paper', 'another_paper', 'difference_accepted_by', 'difference_accepted_at', ...APPROVAL]),
  fields: {
    bill_number: { type: 'autonumber', label: 'Number', autonumberFormat: 'PB-{000000}' },
    supplier_bill_number: {
      type: 'text', label: 'Their Bill Number', maxLength: 100, inlineHelpText: "The number on the supplier's paper. The same number is posted only once for a supplier.",
    },
    total_on_paper: amountIn('currency', 'Total on the Paper', { inlineHelpText: 'With tax. The bill is posted only when its own total is the same.' }),
    // Rule 69. Post refuses a number that differs only in its signs from one in force. A change of number or supplier takes the tick away.
    another_paper: {
      type: 'boolean', label: 'Another Paper', defaultValue: false,
      visibleWhen: P`record.kind != 'settled_outside' && ((has(record.another_paper) && record.another_paper == true) || (record.status == 'draft' && has(record.supplier_bill_number) && record.supplier_bill_number != null))`,
      inlineHelpText: 'Tick it when Post names a bill with nearly the same number, and this is not that paper. Another number or supplier takes the tick away.',
    },
    // Rule 71. Any change of the bill empties both. The third says what they hold for.
    difference_accepted_by: { type: 'user', label: 'Difference Accepted By', readonly: true },
    difference_accepted_at: { type: 'datetime', label: 'Difference Accepted At', readonly: true },
    accepted_differences: { type: 'json', label: 'Accepted Differences', readonly: true, hidden: true, requiredPermissions: ['erp_see_costs'] },
    // Never filled. Whoever may name it in a question holds *Sees costs*: `seesCosts` in src/logic/money/sees-costs.ts.
    for_who_sees_costs: { type: 'boolean', label: 'For Who Sees Costs', readonly: true, hidden: true, requiredPermissions: ['erp_see_costs'] },
    ...approval('Whether the accounts manager has to approve its lines without goods before it is posted.'),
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
