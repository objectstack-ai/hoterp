import { F } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { QUANTITY } from './quantity.js';
import { storedItemCode } from './stored-item-code.js';

/** A row stays when its stock is used up. The pages of an item, a warehouse and a batch leave it out, as the list does. */
const IN_STOCK = { on_hand: { $ne: 0 } };

/** What is on hand: the sum of the ledger for one item, warehouse and batch, kept so that checking stock is one read. */
export const StockBalance = ObjectSchema.create({
  name: 'erp_stock_balance',
  label: 'On Hand',
  pluralLabel: 'On Hand',
  description: 'What is in stock, by item, warehouse and batch.',
  icon: 'boxes',
  managedBy: 'engine-owned',
  sharingModel: 'public_read',
  ownership: 'none',
  // Posting writes many of these at once, and the ledger is itself the history: no activity stream and no comments.
  enable: { activities: false, feeds: false },
  nameField: 'name',
  highlightFields: ['item', 'warehouse', 'batch', 'expires_on', 'on_hand'],
  fields: {
    name: {
      type: 'formula',
      label: 'Name',
      returnType: 'text',
      // A phone cuts it off at the end: whatever the length of the item's name, its code and the warehouse stay readable.
      expression: F`record.item.code + ' · ' + record.warehouse.name + ' · ' + record.item.name`,
    },
    item: {
      type: 'lookup',
      label: 'Item',
      reference: 'erp_item',
      required: true,
      deleteBehavior: 'restrict',
      relatedListColumns: ['warehouse', 'batch', 'on_hand', 'expires_on'],
      relatedListFilter: IN_STOCK,
    },
    // An item is shown by its name with the code beside it. A copy, because a list is sorted by a stored column of its own object only.
    // Posting writes it with a new row, and an item whose code changes writes it again.
    item_code: { ...storedItemCode, required: true },
    warehouse: {
      type: 'lookup',
      label: 'Warehouse',
      reference: 'erp_warehouse',
      required: true,
      deleteBehavior: 'restrict',
      relatedListColumns: ['item', 'item_code', 'batch', 'on_hand', 'expires_on'],
      relatedListFilter: IN_STOCK,
    },
    batch: {
      type: 'lookup',
      label: 'Batch',
      reference: 'erp_batch',
      deleteBehavior: 'restrict',
      relatedListColumns: ['warehouse', 'on_hand'],
      relatedListFilter: IN_STOCK,
    },
    on_hand: {
      ...QUANTITY,
      label: 'On Hand',
      required: true,
      min: 0,
      unitConfig: { unitMode: 'record', unitField: 'unit' },
    },
    // The item's base unit. An item that has not moved may still change it: posting writes it together with the quantity.
    unit: { type: 'text', label: 'Unit', required: true },
    expires_on: {
      type: 'formula',
      label: 'Expires On',
      returnType: 'date',
      expression: F`record.batch.?expires_on.orValue(null)`,
    },
    // Rule 22a. A count writes the first two for every line it posts, also for one without a difference. A movement that may already have
    // been part of that counting writes the third, and the next line that was counted after it takes it away.
    last_counted_at: { type: 'datetime', label: 'Last Counted', readonly: true },
    last_stocktake: { type: 'lookup', label: 'Last Count', reference: 'erp_stock_count', readonly: true, deleteBehavior: 'restrict', relatedList: false },
    count_again_since: {
      type: 'datetime',
      label: 'To Be Counted Again Since',
      readonly: true,
      inlineHelpText: 'Since then a movement is posted that may already have been part of the last count.',
    },
    // An empty batch would not collide in a unique index, so the index is on this text.
    batch_key: {
      type: 'text',
      label: 'Batch Key',
      hidden: true,
      readonly: true,
      expression: F`has(record.batch) && record.batch != null ? record.batch : '-'`,
    },
  },
  indexes: [{ fields: ['item', 'warehouse', 'batch_key'], unique: 'organization' }, { fields: ['warehouse'] }, { fields: ['item_code'] }],
});
