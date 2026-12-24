import { F, P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { atMostFiveDecimals, QUANTITY } from './quantity.js';

/**
 * One item and batch of a count. What the system held is shown to those who post counts only, so that nobody counts
 * towards it.
 */
export const StockCountLine = ObjectSchema.create({
  name: 'erp_stock_count_line',
  label: 'Count Line',
  pluralLabel: 'Count Lines',
  description: 'One item, and one batch of it, on a stock count.',
  icon: 'list-checks',
  sharingModel: 'controlled_by_parent',
  ownership: 'none',
  highlightFields: ['line_number', 'item', 'batch', 'counted_quantity', 'counted_on'],
  fields: {
    stocktake: {
      type: 'master_detail',
      label: 'Count',
      reference: 'erp_stock_count',
      required: true,
      deleteBehavior: 'cascade',
      inlineEdit: 'grid',
      inlineTitle: 'Lines',
      // Narrow enough that the item and the quantity are on a phone together. `autofill: false`: the grid would copy the
      // chosen item's barcode into the line, where it stays when an item without one is chosen after it, and a barcode sets the item.
      inlineColumns: [
        { name: 'barcode', width: 120 },
        { name: 'item', width: 140, autofill: false },
        { name: 'counted_quantity', width: 90 },
        { name: 'batch', width: 140 },
      ],
      relatedListTitle: 'Lines',
      relatedListColumns: ['item', 'batch', 'counted_quantity', 'difference', 'system_quantity', 'counted_on', 'line_number'],
    },
    // The line hook and Load Stock write it: nobody sets a number, so none is there twice.
    line_number: { type: 'number', label: 'Line', scale: 0, readonly: true },
    // The line hook looks the barcode up, fills in the item, and empties this field.
    barcode: {
      type: 'text',
      label: 'Barcode',
      maxLength: 100,
      inlineHelpText: 'Scan or type a barcode. Saving fills in the item. Count in the base unit.',
    },
    item: {
      type: 'lookup',
      label: 'Item',
      reference: 'erp_item',
      requiredWhen: P`isBlank(record.barcode)`,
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
    // An empty batch would not collide in a unique index, so the index is on this text.
    batch_key: {
      type: 'text',
      label: 'Item and Batch',
      hidden: true,
      readonly: true,
      expression: F`has(record.batch) && record.batch != null ? record.batch : '-'`,
    },
  },
  validations: [atMostFiveDecimals('counted_quantity', 'Line {{ record.line_number }}: the counted quantity')],
  indexes: [{ fields: ['stocktake', 'item', 'batch_key'], unique: 'organization' }],
});
