import { F, P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { atMostFiveDecimals, QUANTITY } from './quantity.js';
import { onShelf, shelfPlace } from './shelf-fields.js';

/**
 * One item, batch and shelf of a count. What the system held is shown to those who post counts only, so that nobody counts
 * towards it.
 */
export const StockCountLine = ObjectSchema.create({
  name: 'erp_stock_count_line',
  label: 'Count Line',
  pluralLabel: 'Count Lines',
  description: 'One item, and one batch of it on one shelf, on a stock count.',
  icon: 'list-checks',
  color: 'green',
  sharingModel: 'controlled_by_parent',
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['line_number', 'item', 'batch', 'shelf', 'counted_quantity', 'counted_on'],
  fields: {
    name: { type: 'formula', label: 'Name', returnType: 'text', expression: F`record.stocktake.count_number + ' · ' + string(record.line_number)` },
    stocktake: {
      type: 'master_detail',
      label: 'Count',
      reference: 'erp_stock_count',
      required: true,
      deleteBehavior: 'cascade',
    },
    // The line hook and Load Stock write it: nobody sets a number, so none is there twice.
    line_number: { type: 'number', label: 'Line', scale: 0, readonly: true },
    // The line hook looks the barcode up, fills in the item, and empties this field. Its name: as on a movement line.
    scanned_barcode: {
      type: 'text',
      label: 'Barcode',
      maxLength: 100,
      inlineHelpText: 'Scan or type a barcode. Saving fills in the item. Count in the base unit.',
    },
    item: {
      type: 'lookup',
      label: 'Item',
      reference: 'erp_item',
      requiredWhen: P`isBlank(record.scanned_barcode)`,
      deleteBehavior: 'restrict',
      descriptionField: 'code',
    },
    batch: {
      type: 'lookup',
      label: 'Batch',
      reference: 'erp_batch',
      deleteBehavior: 'restrict',
      descriptionField: 'expires_on',
      dependsOn: ['item'],
    },
    shelf: { ...onShelf('stocktake.warehouse'), inlineHelpText: 'Where it was counted. Leave empty what is not on a shelf.' },
    shelf_place: shelfPlace,
    counted_quantity: {
      ...QUANTITY,
      label: 'Counted',
      min: 0,
      inlineHelpText: "In the item's base unit. Leave empty what was not counted; 0 means none were there.",
    },
    counted_on: {
      type: 'datetime',
      label: 'Counted On',
      readonly: true,
      inlineHelpText: 'When the quantity was first saved. To count again, empty the quantity, save, and enter it anew.',
    },
    // Written when the line is deleted, for the day it comes back from the recycle bin.
    counted_in: { type: 'lookup', label: 'Counted In', reference: 'erp_warehouse', readonly: true, hidden: true, deleteBehavior: 'set_null', relatedList: false },
    system_quantity: {
      ...QUANTITY,
      label: 'In the System',
      readonly: true,
      requiredPermissions: ['erp_post_count'],
      inlineHelpText: 'What the system held at the time of counting, as worked out by Work Out Differences or by Post.',
    },
    difference: {
      ...QUANTITY,
      label: 'Difference',
      readonly: true,
      requiredPermissions: ['erp_post_count'],
      expression: F`has(record.counted_quantity) && record.counted_quantity != null && has(record.system_quantity) && record.system_quantity != null ? round((double(record.counted_quantity) - double(record.system_quantity)) * 100000.0) / 100000.0 : null`,
    },
    // As on the stock balance. An empty batch would not collide in a unique index, so the index is on this text.
    batch_key: {
      type: 'text',
      label: 'Batch and Shelf',
      hidden: true,
      readonly: true,
      expression: F`(has(record.batch) && record.batch != null ? record.batch : '-') + (has(record.shelf) && record.shelf != null ? '|' + record.shelf : '')`,
    },
  },
  validations: [atMostFiveDecimals('counted_quantity', 'Line {{ record.line_number }}: the counted quantity')],
  indexes: [{ fields: ['stocktake', 'item', 'batch_key'], unique: 'organization' }],
});
