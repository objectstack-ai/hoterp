import { F, P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { countedQuantity, storedBaseUnit } from './making.js';
import { holdOfLine } from './quality-fields.js';
import { atMostFiveDecimals, QUANTITY } from './quantity.js';

export const MaterialIssueLine = ObjectSchema.create({
  name: 'erp_material_issue_line',
  label: 'Issue or Return Line',
  pluralLabel: 'Issue and Return Lines',
  description: 'One item, and one batch of it, that is handed out for a work order or brought back.',
  icon: 'list',
  sharingModel: 'controlled_by_parent',
  ownership: 'none',
  highlightFields: ['line_number', 'item', 'batch', 'quantity', 'unit', 'material'],
  fieldGroups: [
    {
      key: 'line',
      label: 'Line',
      fields: ['material_issue', 'line_number', 'scanned_barcode', 'material', 'item', 'item_code', 'batch', 'quantity', 'unit', 'base_quantity', 'base_units_per_unit', 'hold'],
    },
  ],
  fields: {
    material_issue: {
      type: 'master_detail',
      label: 'Issue or Return',
      reference: 'erp_material_issue',
      required: true,
      deleteBehavior: 'cascade',
      inlineEdit: 'grid',
      inlineTitle: 'Lines',
      // In the order of the work, and narrow enough that barcode, item and quantity are on a phone together.
      inlineColumns: [
        { name: 'scanned_barcode', width: 120 },
        { name: 'item', width: 140 },
        { name: 'quantity', width: 90 },
        { name: 'unit', width: 110 },
        { name: 'batch', width: 140 },
        { name: 'material', width: 160 },
      ],
      relatedListTitle: 'Lines',
      relatedListColumns: ['line_number', 'item', 'batch', 'quantity', 'base_quantity', 'material'],
    },
    line_number: { type: 'number', label: 'Line', scale: 0, readonly: true },
    // The line hook looks the barcode up, fills in the item and its unit, and empties this field. ⛔ Not called `barcode`: the grid copies what the chosen
    // item has under the same name (#97).
    scanned_barcode: {
      type: 'text',
      label: 'Barcode',
      maxLength: 100,
      inlineHelpText: 'Scan or type a barcode. Saving fills in the item and its unit.',
    },
    material: {
      type: 'lookup',
      label: 'Material of the Order',
      reference: 'erp_work_order_material',
      deleteBehavior: 'restrict',
      descriptionField: 'still_needed_quantity',
      lookupAutofill: [{ target: 'item', source: 'item', overwrite: true }, { target: 'unit', source: 'base_unit', overwrite: true }],
      relatedListTitle: 'Issues and Returns',
      relatedListColumns: ['material_issue', 'batch', 'quantity', 'base_quantity'],
      inlineHelpText: 'Left empty, posting finds the material of the order with this item. An item that nobody planned is added to the order.',
    },
    item: {
      type: 'lookup',
      label: 'Item',
      reference: 'erp_item',
      requiredWhen: P`isBlank(record.scanned_barcode) && isBlank(record.material)`,
      deleteBehavior: 'restrict',
      descriptionField: 'code',
      lookupAutofill: [{ target: 'unit', source: 'base_unit', overwrite: true }],
      relatedList: false,
    },
    item_code: { type: 'formula', label: 'Item Code', returnType: 'text', expression: F`record.item.code` },
    batch: {
      type: 'lookup',
      label: 'Batch',
      reference: 'erp_batch',
      deleteBehavior: 'restrict',
      descriptionField: 'expires_on',
      dependsOn: ['item'],
      relatedList: false,
    },
    quantity: {
      ...QUANTITY,
      label: 'Quantity',
      required: true,
      unitConfig: { unitMode: 'record', unitField: 'unit' },
    },
    unit: { type: 'text', label: 'Unit', inlineHelpText: "The item's base unit or one of its other units." },
    base_units_per_unit: { ...QUANTITY, label: 'Base Units per Unit', readonly: true, inlineHelpText: 'What the unit held when this was posted.' },
    base_quantity: { ...countedQuantity('In Base Units'), defaultValue: undefined },
    base_unit: storedBaseUnit,
    hold: holdOfLine,
  },
  validations: [atMostFiveDecimals('quantity', 'Line {{ record.line_number }}: the quantity')],
  // By batch: Where Did It Go.
  indexes: [{ fields: ['material_issue', 'line_number'] }, { fields: ['material'] }, { fields: ['batch'] }, { fields: ['hold'] }],
});
