import { F } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { QUANTITY } from './quantity.js';
import { keptShelf } from './shelf-fields.js';
import { storedItemCode } from './stored-item-code.js';

/** A row stays when its stock is used up. The pages of an item, a warehouse and a batch leave it out, as the list does. */
const IN_STOCK = { on_hand: { $ne: 0 } };

/** A part of what is on hand. */
const PART_OF_IT = { ...QUANTITY, min: 0, defaultValue: 0, readonly: true, unitConfig: { unitMode: 'record' as const, unitField: 'unit' } };

/** What is on hand: the sum of the ledger for one item, warehouse, batch and shelf, kept so that checking stock is one read. */
export const StockBalance = ObjectSchema.create({
  name: 'erp_stock_balance',
  label: 'On Hand',
  pluralLabel: 'On Hand',
  description: 'What is in stock, by item, warehouse, batch and shelf.',
  icon: 'boxes',
  color: 'teal',
  managedBy: 'engine-owned',
  sharingModel: 'public_read',
  ownership: 'none',
  // Posting writes many of these at once, and the ledger is itself the history: no activity stream and no comments.
  enable: { activities: false, feeds: false },
  nameField: 'name',
  // A phone shows the first three after what is in the name, but only where a list declares no columns: a card follows the columns of its list. The quantity is one of them.
  highlightFields: ['item', 'warehouse', 'batch', 'expires_on', 'on_hand', 'shelf', 'usable_here', 'waiting', 'held', 'batch_blocked'],
  fields: {
    name: {
      type: 'formula',
      label: 'Name',
      returnType: 'text',
      // A phone cuts it off at the end: whatever the length of the item's name, its code, the warehouse and the shelf stay readable. The card of the list has no room for a column more.
      expression: F`record.item.code + ' · ' + record.warehouse.name + (record.shelf.?code.orValue('') == '' ? '' : ' · ' + record.shelf.code) + ' · ' + record.item.name`,
    },
    item: {
      type: 'lookup',
      label: 'Item',
      reference: 'erp_item',
      required: true,
      deleteBehavior: 'restrict',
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
      relatedListFilter: IN_STOCK,
    },
    batch: {
      type: 'lookup',
      label: 'Batch',
      reference: 'erp_batch',
      deleteBehavior: 'restrict',
      relatedListFilter: IN_STOCK,
    },
    // Rule 381 of docs/stages/07/design.md. Empty: not on a shelf.
    shelf: { ...keptShelf, relatedListFilter: IN_STOCK },
    // For the view Not on a Shelf (rule 386) and its button.
    warehouse_has_shelves: { type: 'formula', label: 'Warehouse Has Shelves', returnType: 'boolean', hidden: true, expression: F`record.warehouse.?has_shelves.orValue(false)` },
    on_hand: {
      ...QUANTITY,
      label: 'On Hand',
      required: true,
      min: 0,
      unitConfig: { unitMode: 'record', unitField: 'unit' },
    },
    // Rule 204: what of it nobody may use. Posting writes both together with the quantity, and on hand is never less than the two.
    waiting: { ...PART_OF_IT, label: 'Waiting', inlineHelpText: 'Waits until somebody has inspected it.' },
    held: { ...PART_OF_IT, label: 'Held', inlineHelpText: 'Is not OK or was put aside, and nobody has decided about it yet.' },
    // ⛔ It does not know whether the batch is blocked or has expired.
    usable_here: {
      ...PART_OF_IT,
      label: 'Usable Here',
      defaultValue: undefined,
      expression: F`round((double(record.on_hand) - double(record.waiting) - double(record.held)) * 100000.0) / 100000.0`,
      inlineHelpText: 'On hand, less what waits and what is held. A batch that is blocked or has expired is usable nowhere all the same.',
    },
    // The item's base unit. An item that has not moved may still change it: posting writes it together with the quantity.
    unit: { type: 'text', label: 'Unit', required: true },
    expires_on: {
      type: 'formula',
      label: 'Expires On',
      returnType: 'date',
      expression: F`record.batch.?expires_on.orValue(null)`,
    },
    batch_blocked: {
      type: 'formula',
      label: 'Batch Blocked',
      returnType: 'boolean',
      expression: F`record.batch.?blocked_since.orValue(null) != null`,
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
      expression: F`(has(record.batch) && record.batch != null ? record.batch : '-') + (has(record.shelf) && record.shelf != null ? '|' + record.shelf : '')`,
    },
  },
  indexes: [{ fields: ['item', 'warehouse', 'batch_key'], unique: 'organization' }, { fields: ['warehouse'] }, { fields: ['item_code'] }, { fields: ['shelf'] }],
});
