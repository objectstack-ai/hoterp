import { P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';

export const Batch = ObjectSchema.create({
  name: 'erp_batch',
  label: 'Batch',
  pluralLabel: 'Batches',
  description: 'Goods of one item that were made or delivered together.',
  icon: 'layers',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'batch_number',
  highlightFields: ['batch_number', 'item', 'expires_on', 'supplier_batch_number'],
  searchableFields: ['batch_number', 'supplier_batch_number'],
  relatedLists: [
    { list: 'erp_stock_balance', columns: ['warehouse', 'on_hand'] },
    { list: 'erp_stock_ledger', columns: ['source_document_number', 'ledger_date', 'quantity', 'warehouse', 'reason'] },
  ],
  fieldGroups: [
    { key: 'batch', label: 'Batch', fields: ['batch_number', 'item', 'supplier_batch_number', 'made_on', 'expires_on'] },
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
  },
  indexes: [{ fields: ['item', 'batch_number'], unique: 'organization' }],
});
