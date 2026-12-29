import { P, cel } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { companyAmount } from './costs.js';
import { POSTED_CLOSED_STATES, forBodies, postedAt, postedStatus } from './order-lines.js';

const isKind = (kind: string) => ({ dialect: 'cel' as const, source: `has(record.kind) && record.kind == '${kind}'` });

/** Freight and duty that belong to goods that came in, or the cost of goods that came in without one: rules 75 and 76 of docs/stages/03/design.md. */
export const CostEntry = ObjectSchema.create({
  name: 'erp_cost_entry',
  label: 'Cost Entry',
  pluralLabel: 'Cost Entries',
  description: 'Freight and duty on goods that came in, and costs that were missing or wrong.',
  icon: 'circle-plus',
  color: 'amber',
  sharingModel: 'public_read', // who writes which kind: the sets, in src/security/permission-sets.ts
  ownership: 'none',
  nameField: 'entry_number',
  stageField: false,
  pinOverview: false, // see src/pages/lines.ts
  closedStates: POSTED_CLOSED_STATES,
  // A phone shows the first three after the number, but only where a list declares no columns: a card follows the columns of its list.
  highlightFields: ['entry_number', 'kind', 'status', 'amount', 'entry_date', 'reverses'],
  searchableFields: ['entry_number', 'note'],
  enable: { files: true, clone: false },
  relatedLists: [
    { list: 'erp_cost_entry_line', label: 'Lines', columns: ['line_number', 'item', 'receipt_line', 'movement_line', 'count_line', 'conversion_line', 'unit_cost', 'share'] }, { list: 'erp_cost_entry', label: 'Reversed By' }, '*',
  ],
  fieldGroups: [
    { key: 'entry', label: 'Cost Entry', fields: ['entry_number', 'status', 'kind', 'entry_date', 'amount', 'conversion', 'spread', 'purchase_bill_line', 'reverses'] },
    {
      key: 'lines', label: 'Lines', relatedList: 'erp_cost_entry_line',
      formColumns: [
        { name: 'receipt_line', width: 170, autofill: false },
        { name: 'movement_line', width: 170, autofill: false },
        { name: 'unit_cost', width: 110 },
        { name: 'count_line', width: 170, autofill: false },
        { name: 'item', width: 140 },
      ],
    },
    { key: 'more', label: 'More', fields: ['note', 'posted_at'] },
  ],
  fields: {
    entry_number: { type: 'autonumber', label: 'Number', autonumberFormat: 'CE-{000000}' },
    status: postedStatus,
    posted_at: postedAt,
    kind: {
      // Without a default: the stock manager writes one of them, and Accounts the other.
      type: 'select', label: 'Kind', required: true,
      options: [
        { value: 'added_cost', label: 'Added Cost', color: 'purple' },
        { value: 'set_cost', label: 'Set Cost', color: 'blue' },
      ],
      inlineHelpText: 'Added Cost spreads freight or duty over goods. Set Cost says what goods cost that came in without a cost, or with a wrong one.',
    },
    entry_date: { type: 'date', label: 'Date', required: true, defaultValue: cel`today()`, inlineHelpText: 'It may be earlier than today, not later.' },
    amount: companyAmount('Amount', { min: 0, requiredPermissions: ['erp_see_costs'], visibleWhen: isKind('added_cost'), inlineHelpText: "In the company's own currency. When it comes from a line of a supplier's bill, the cost of that line." }),
    // Rule 368 of docs/stages/07/design.md: Post writes a line for each that came in, and shares the amount as the conversion shares its cost.
    conversion: {
      type: 'lookup', label: 'Conversion', reference: 'erp_conversion', deleteBehavior: 'restrict', visibleWhen: isKind('added_cost'), lookupFilters: [{ field: 'status', operator: 'eq', value: 'posted' }],
      inlineHelpText: 'For work or a bill that belongs to a conversion: what came in gets the amount, shared as its cost is. Leave the lines empty then.',
    },
    spread: {
      type: 'select', label: 'Spread', defaultValue: 'by_value', visibleWhen: { dialect: 'cel' as const, source: `${isKind('added_cost').source} && (!has(record.conversion) || record.conversion == null)` },
      options: [{ value: 'by_value', label: 'By Value' }, { value: 'by_quantity', label: 'By Quantity' }],
      inlineHelpText: 'By what the goods cost, or by how many there are.',
    },
    purchase_bill_line: {
      type: 'lookup', label: "Line of a Supplier's Bill", reference: 'erp_purchase_bill_line', deleteBehavior: 'restrict', visibleWhen: isKind('added_cost'),
      // Beside the name a picker shows the first two that a line has: of freight the category and the amount.
      lookupColumns: ['name', 'category', 'item', 'amount', 'description'],
      inlineHelpText: 'The freight or duty that the supplier billed. Leave it empty when there is no bill.',
    },
    note: { type: 'textarea', label: 'Note', maxLength: 2000 },
    ...forBodies,
    reverses: {
      type: 'lookup', label: 'Reverses', reference: 'erp_cost_entry', readonly: true, deleteBehavior: 'restrict', visibleWhen: P`has(record.reverses) && record.reverses != null`,
    },
  },
  indexes: [{ fields: ['status', 'entry_date'] }, { fields: ['purchase_bill_line'] }, { fields: ['conversion'] }],
});
