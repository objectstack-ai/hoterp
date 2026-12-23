import { P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';

export const StockMovementLine = ObjectSchema.create({
  name: 'erp_stock_movement_line',
  label: 'Movement Line',
  pluralLabel: 'Movement Lines',
  description: 'One item, and one batch of it, on a stock movement.',
  icon: 'list',
  sharingModel: 'controlled_by_parent',
  ownership: 'none',
  highlightFields: ['line_number', 'item', 'batch', 'quantity', 'unit', 'base_quantity'],
  fields: {
    stock_movement: {
      type: 'master_detail',
      label: 'Movement',
      reference: 'erp_stock_movement',
      required: true,
      deleteBehavior: 'cascade',
      inlineEdit: 'grid',
      inlineTitle: 'Lines',
      // In the order of the work, and narrow enough that barcode, item and quantity are on a phone together.
      inlineColumns: [
        { name: 'barcode', width: 120 },
        { name: 'item', width: 140 },
        { name: 'quantity', width: 90 },
        { name: 'unit', width: 110 },
        { name: 'batch', width: 140 },
        { name: 'unit_cost', width: 100 },
      ],
      relatedListTitle: 'Lines',
      relatedListColumns: ['line_number', 'item', 'batch', 'quantity', 'base_quantity', 'unit_cost'],
    },
    // The line grid writes the place of each row, counted from 0, into the first field that has a name like this one or `line_number`.
    // So this one stands first, and the line hook keeps the two together.
    position: { type: 'number', label: 'Position', scale: 0, min: 0, hidden: true },
    line_number: { type: 'number', label: 'Line', scale: 0, min: 1, inlineHelpText: 'Leave it empty to add the line at the end.' },
    // The line hook looks the barcode up, fills in the item and its unit, and empties this field.
    barcode: {
      type: 'text',
      label: 'Barcode',
      maxLength: 100,
      inlineHelpText: 'Scan or type a barcode. Saving fills in the item and its unit.',
    },
    item: {
      type: 'lookup',
      label: 'Item',
      reference: 'erp_item',
      requiredWhen: P`isBlank(record.barcode)`,
      deleteBehavior: 'restrict',
      descriptionField: 'code',
      lookupAutofill: [{ target: 'unit', source: 'base_unit', overwrite: true }],
    },
    batch: {
      type: 'lookup',
      label: 'Batch',
      reference: 'erp_batch',
      deleteBehavior: 'restrict',
      descriptionField: 'expires_on',
      dependsOn: ['item'],
    },
    quantity: {
      type: 'number',
      label: 'Quantity',
      required: true,
      precision: 15,
      scale: 5,
      unitConfig: { unitMode: 'record', unitField: 'unit' },
    },
    unit: { type: 'text', label: 'Unit', inlineHelpText: "The item's base unit or one of its other units." },
    base_units_per_unit: {
      type: 'number',
      label: 'Base Units per Unit',
      readonly: true,
      precision: 15,
      scale: 5,
      inlineHelpText: 'What the unit held when the movement was posted.',
    },
    // Quantity times base units per unit, rounded half away from zero to the item's decimals, line by line. Written by posting.
    base_quantity: { type: 'number', label: 'In Base Units', readonly: true, precision: 15, scale: 5 },
    unit_cost: {
      type: 'number',
      label: 'Unit Cost',
      precision: 15,
      scale: 5,
      min: 0,
      requiredPermissions: ['erp_see_costs'],
      inlineHelpText: "What one unit of this line cost, in the company's own currency. For receipts only.",
    },
  },
  indexes: [{ fields: ['stock_movement', 'line_number'] }],
});
