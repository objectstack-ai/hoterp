import { F } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { countedQuantity, howTaken, storedBaseUnit, wastePercent } from './making.js';
import { atMostFiveDecimals, QUANTITY } from './quantity.js';

export const BillOfMaterialsLine = ObjectSchema.create({
  name: 'erp_bill_of_materials_line',
  label: 'Bill of Materials Line',
  pluralLabel: 'Bill of Materials Lines',
  description: 'One material on a bill of materials.',
  icon: 'list',
  color: 'teal',
  sharingModel: 'controlled_by_parent',
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['line_number', 'item', 'quantity', 'unit', 'waste_percent', 'how_taken', 'operation'],
  fields: {
    name: { type: 'formula', label: 'Name', returnType: 'text', expression: F`record.item.name + ' · ' + string(record.line_number)` },
    bill: {
      type: 'master_detail',
      label: 'Bill of Materials',
      reference: 'erp_bill_of_materials',
      required: true,
      deleteBehavior: 'cascade',
    },
    line_number: { type: 'number', label: 'Line', scale: 0, readonly: true },
    item: {
      type: 'lookup',
      label: 'Item',
      reference: 'erp_item',
      required: true,
      deleteBehavior: 'restrict',
      descriptionField: 'code',
      lookupFilters: [{ field: 'active', operator: 'eq', value: true }],
      lookupAutofill: [{ target: 'unit', source: 'base_unit', overwrite: true }],
    },
    item_code: { type: 'formula', label: 'Item Code', returnType: 'text', expression: F`record.item.code` },
    quantity: {
      ...QUANTITY,
      label: 'Quantity',
      required: true,
      min: 0,
      unitConfig: { unitMode: 'record', unitField: 'unit' },
      inlineHelpText: 'For the quantity that the bill of materials makes.',
    },
    unit: { type: 'text', label: 'Unit', inlineHelpText: "The item's base unit or one of its other units." },
    base_units_per_unit: {
      ...QUANTITY,
      label: 'Base Units per Unit',
      readonly: true,
      inlineHelpText: 'What the unit held when the bill of materials was first activated.',
    },
    base_quantity: { ...countedQuantity('In Base Units'), defaultValue: undefined },
    base_unit: storedBaseUnit,
    waste_percent: wastePercent,
    how_taken: howTaken,
    operation: {
      type: 'lookup',
      label: 'Operation',
      reference: 'erp_bill_of_materials_operation',
      deleteBehavior: 'restrict',
      dependsOn: ['bill'],
      relatedList: false,
      inlineHelpText: 'The operation that uses it. Left empty, it is the first one that is reported.',
    },
  },
  validations: [atMostFiveDecimals('quantity', 'Line {{ record.line_number }}: the quantity')],
  indexes: [{ fields: ['bill', 'line_number'] }, { fields: ['item'] }],
});
