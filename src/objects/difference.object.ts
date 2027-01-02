import { P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { KINDS, SAID } from './kept-numbers.js';

const link = (label: string, reference: string) => ({ type: 'lookup' as const, label, reference, readonly: true, deleteBehavior: 'set_null' as const, relatedList: false as const });
const REBUILT = P`has(record.rebuilt_at) && record.rebuilt_at != null`;

/**
 * Rules 401 to 406 of docs/stages/07/design.md: a number that the app keeps and that is not what its source gives. The check writes it and *Rebuild* does, and nobody else (src/logic/checks/).
 *
 * ⛔ Private: a set that says nothing about it shows none. Those of money are only for whoever reads what is owed, and the rules of the rows are in src/security/permission-sets.ts.
 */
export const Difference = ObjectSchema.create({
  name: 'erp_difference',
  label: 'Difference',
  pluralLabel: 'Differences',
  description: 'A number that the app keeps and that is not what the ledger or the documents give.',
  icon: 'scale',
  color: 'orange',
  managedBy: 'engine-owned',
  sharingModel: 'public_read',
  ownership: 'none',
  stageField: false,
  enable: { activities: false, feeds: false, clone: false },
  nameField: 'record_name',
  highlightFields: ['kind', 'kept', 'worked_out', 'status', 'found_at'],
  searchableFields: ['record_name'],
  fieldGroups: [
    { key: 'difference', label: 'Difference', fields: ['record_name', 'record', 'kind', 'differs', 'kept', 'worked_out', 'value_kept', 'value_worked_out', 'unit', 'currency', 'status', 'whose'] },
    { key: 'of', label: 'Of', fields: ['item', 'warehouse', 'batch', 'shelf', 'customer', 'supplier'] },
    { key: 'found', label: 'Found', fields: ['found_at', 'found_by', 'looked_at'] },
    { key: 'rebuilt', label: 'Rebuilt', fields: ['rebuilt_by', 'rebuilt_at', 'note'] },
  ],
  fields: {
    record_name: { type: 'text', label: 'Where', required: true, readonly: true, maxLength: 500, inlineHelpText: 'The item and where it lies, the document and its line, or the item in the costs.' },
    object: { type: 'text', label: 'Object', required: true, readonly: true, hidden: true, maxLength: 100 },
    record: { type: 'text', label: 'Record', readonly: true, maxLength: 100, referenceVia: 'object', inlineHelpText: 'Empty when it is missing.' },
    kind: { type: 'select', label: 'Number', required: true, readonly: true, options: KINDS.map(({ value, label }) => ({ value, label })) },
    whose: {
      type: 'select', label: 'Of', required: true, readonly: true, inlineHelpText: 'Who puts it right: the stock manager, or the accounts manager.',
      options: [{ value: 'stock', label: 'Stock', color: 'blue' }, { value: 'money', label: 'Money', color: 'purple' }],
    },
    // Texts, in the decimals of the item or the currency, because those of a line of a document are names too.
    kept: { type: 'text', label: 'Kept', readonly: true, maxLength: 1000, inlineHelpText: 'Empty when there is no record that keeps it, and for what an item is worth, which has fields of its own.' },
    worked_out: { type: 'text', label: 'Worked Out', readonly: true, maxLength: 1000, inlineHelpText: 'What the ledger or the documents give. Empty for a line that has no row in the ledger, and for what an item is worth.' },
    // What goods cost is for whoever sees costs (rule 401, and stage 3, *Who may do what*). Without that the difference is read with its item.
    value_kept: { type: 'text', label: 'Value Kept', readonly: true, maxLength: 100, requiredPermissions: ['erp_see_costs'], visibleWhen: P`record.kind == 'cost_value'` },
    value_worked_out: { type: 'text', label: 'Value Worked Out', readonly: true, maxLength: 100, requiredPermissions: ['erp_see_costs'], visibleWhen: P`record.kind == 'cost_value'` },
    differs: { type: 'multiselect', label: 'What Differs', readonly: true, options: SAID.map(({ value, label }) => ({ value, label })), visibleWhen: P`record.kind == 'document_line'` },
    unit: { type: 'text', label: 'Unit', readonly: true, maxLength: 20 },
    currency: { type: 'text', label: 'Currency', valueDomain: 'iso_4217_currency', readonly: true, maxLength: 10 },
    item: { ...link('Item', 'erp_item'), descriptionField: 'code' },
    warehouse: link('Warehouse', 'erp_warehouse'),
    batch: link('Batch', 'erp_batch'),
    shelf: { ...link('Shelf', 'erp_shelf'), descriptionField: 'path' },
    customer: link('Customer', 'erp_customer'),
    supplier: link('Supplier', 'erp_supplier'),
    status: {
      type: 'select', label: 'Status', required: true, readonly: true, defaultValue: 'open',
      options: [{ value: 'open', label: 'Open', color: 'red' }, { value: 'gone', label: 'Gone', color: 'gray' }, { value: 'rebuilt', label: 'Rebuilt', color: 'green' }],
    },
    found_at: { type: 'datetime', label: 'Found', required: true, readonly: true },
    found_by: { type: 'lookup', label: 'Found by Check', reference: 'erp_check', readonly: true, deleteBehavior: 'set_null', inlineHelpText: 'Empty when that check is older than 400 days and was deleted.' },
    looked_at: { type: 'datetime', label: 'Last Looked At', readonly: true },
    rebuilt_by: { type: 'user', label: 'Rebuilt By', readonly: true, deleteBehavior: 'set_null', visibleWhen: REBUILT },
    rebuilt_at: { type: 'datetime', label: 'Rebuilt', readonly: true, visibleWhen: REBUILT, inlineHelpText: 'An item in the costs stays open until the costs are worked out again, which takes ten minutes or so.' },
    note: { type: 'textarea', label: 'Note', readonly: true, maxLength: 2000, visibleWhen: REBUILT },
    // What the number is kept for, and the same with its kind while it is open: one open row for each.
    key: { type: 'text', label: 'Key', required: true, readonly: true, hidden: true, maxLength: 300 },
    open_key: { type: 'text', label: 'Open Key', readonly: true, hidden: true, maxLength: 300 },
    told: { type: 'boolean', label: 'Told', readonly: true, hidden: true, defaultValue: false },
  },
  indexes: [{ fields: ['open_key'], unique: 'organization' }, { fields: ['status', 'whose'] }, { fields: ['found_at'] }],
});
