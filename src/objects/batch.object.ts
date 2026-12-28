import { P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';

/** Nobody may use a blocked batch, in any warehouse, also what comes in later (rule 215). *Block Batch* and *Unblock Batch* write it, and never a person. */
const BLOCKED = P`has(record.blocked_since) && record.blocked_since != null`;

export const Batch = ObjectSchema.create({
  name: 'erp_batch',
  label: 'Batch',
  pluralLabel: 'Batches',
  description: 'Goods of one item that were made or delivered together.',
  icon: 'layers',
  color: 'purple',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'batch_number',
  // A phone's list shows the first ones that are filled in: why it is blocked stands before the date.
  highlightFields: ['batch_number', 'item', 'blocked_because', 'expires_on', 'supplier_batch_number'],
  searchableFields: ['batch_number', 'supplier_batch_number'],
  relatedLists: [
    { list: 'erp_stock_balance', columns: ['warehouse', 'on_hand', 'waiting', 'held'] },
    { list: 'erp_stock_ledger', columns: ['source_document_number', 'ledger_date', 'quantity', 'warehouse', 'reason'] },
    'erp_inspection',
    'erp_hold',
  ],
  fieldGroups: [
    { key: 'batch', label: 'Batch', fields: ['batch_number', 'item', 'supplier_batch_number', 'made_on', 'expires_on'] },
    { key: 'block', label: 'Blocked', fields: ['blocked_since', 'blocked_because', 'blocked_by'], visibleWhen: BLOCKED },
  ],
  fields: {
    batch_number: { type: 'text', label: 'Batch Number', required: true, maxLength: 100 },
    item: {
      type: 'lookup',
      label: 'Item',
      reference: 'erp_item',
      required: true,
      deleteBehavior: 'restrict',
      descriptionField: 'code',
      readonlyWhen: P`true`, // set on create, then fixed
      lookupFilters: [{ field: 'batch_tracked', operator: 'eq', value: true }],
    },
    supplier_batch_number: { type: 'text', label: "Supplier's Batch Number", maxLength: 100 },
    made_on: { type: 'date', label: 'Made On' },
    expires_on: {
      type: 'date',
      label: 'Expires On',
      inlineHelpText: 'The last day the batch can be used. After it, the batch can only be scrapped or sent back.',
    },
    blocked_since: { type: 'datetime', label: 'Blocked Since', readonly: true, visibleWhen: BLOCKED, inlineHelpText: 'Nothing of this batch may be used, in any warehouse.' },
    blocked_because: { type: 'textarea', label: 'Why It Is Blocked', readonly: true, maxLength: 1000, visibleWhen: BLOCKED },
    blocked_by: { type: 'user', label: 'Blocked By', reference: 'sys_user', readonly: true, deleteBehavior: 'set_null', visibleWhen: BLOCKED },
  },
  indexes: [{ fields: ['blocked_since'] }, { fields: ['item', 'batch_number'], unique: 'organization' }],
});
