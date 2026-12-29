import { F } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { QUANTITY } from './quantity.js';
import { ISSUE_REASONS, LEDGER_ONLY_REASONS, OTHER_REASON, RECEIPT_REASONS } from './stock-reasons.js';
import { keptShelf } from './shelf-fields.js';

/**
 * Every change of stock. Rows are written by posting and never changed; a correction is a new row with the opposite
 * quantity. ⛔ No running balance and no money: stage 3 values these rows in a ledger of its own.
 */
export const StockLedger = ObjectSchema.create({
  name: 'erp_stock_ledger',
  label: 'Ledger Row',
  pluralLabel: 'Stock Ledger',
  description: 'Every change of stock, in the order it was posted.',
  icon: 'scroll-text',
  color: 'purple',
  managedBy: 'append-only',
  sharingModel: 'public_read',
  ownership: 'none',
  // Posting writes many of these at once, and the ledger is itself the history: no activity stream and no comments.
  enable: { activities: false, feeds: false },
  nameField: 'source_document_number',
  highlightFields: ['ledger_date', 'item', 'warehouse', 'batch', 'quantity', 'reason', 'source_document_number'],
  searchableFields: ['source_document_number'],
  relatedLists: [{ list: 'erp_stock_ledger', label: 'Reversed By' }, '*'],
  fields: {
    ledger_date: { type: 'date', label: 'Date', required: true },
    item: {
      type: 'lookup',
      label: 'Item',
      reference: 'erp_item',
      required: true,
      deleteBehavior: 'restrict',
    },
    // An item is shown by its name with the code beside it.
    item_code: { type: 'formula', label: 'Item Code', returnType: 'text', expression: F`record.item.code` },
    warehouse: {
      type: 'lookup',
      label: 'Warehouse',
      reference: 'erp_warehouse',
      required: true,
      deleteBehavior: 'restrict',
    },
    batch: {
      type: 'lookup',
      label: 'Batch',
      reference: 'erp_batch',
      deleteBehavior: 'restrict',
    },
    shelf: keptShelf,
    quantity: {
      ...QUANTITY,
      label: 'Quantity',
      required: true,
      unitConfig: { unitMode: 'record', unitField: 'unit' },
      description: 'In the base unit: above zero came in, below zero went out.',
    },
    unit: { type: 'text', label: 'Unit', required: true, description: "The item's base unit." },
    reason: {
      type: 'select',
      label: 'Reason',
      required: true,
      options: [...RECEIPT_REASONS, ...ISSUE_REASONS, OTHER_REASON, ...LEDGER_ONLY_REASONS],
    },
    // The source is an object and a record instead of one lookup per document, so that later stages add no columns.
    source_object: { type: 'text', label: 'Source Object', required: true, maxLength: 100 },
    source_record: { type: 'text', label: 'Source Record', required: true, maxLength: 100, referenceVia: 'source_object' },
    source_line: { type: 'text', label: 'Source Line', required: true, maxLength: 100 },
    source_line_number: { type: 'number', label: 'Line', required: true, scale: 0 },
    source_document_number: { type: 'text', label: 'Document', required: true, maxLength: 100 },
    reverses: {
      type: 'lookup',
      label: 'Reverses',
      reference: 'erp_stock_ledger',
      deleteBehavior: 'restrict',
    },
    posted_by: { type: 'user', label: 'Posted By', required: true },
    posted_at: { type: 'datetime', label: 'Posted At', required: true },
  },
  // The last three are for a ledger of ten years, in which a few items have hundreds of thousands of rows: the list with the newest first, what was posted about an item since a moment, and its rows a thousand at a time.
  // How long each takes with and without them: docs/stages/01/ten-years.md.
  indexes: [
    { fields: ['item', 'warehouse', 'batch', 'ledger_date'] },
    { fields: ['source_object', 'source_record'] },
    { fields: ['source_line'] },
    { fields: ['posted_at'] },
    { fields: ['item', 'posted_at'] },
    { fields: ['item', 'id'] },
  ],
});
