import { F } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { countedQuantity, finishedOn, howTaken, madeQuantity, storedBaseUnit, wastePercent } from './making.js';
import { atMostFiveDecimals } from './quantity.js';

export const WorkOrderMaterial = ObjectSchema.create({
  name: 'erp_work_order_material',
  label: 'Work Order Material',
  pluralLabel: 'Work Order Materials',
  description: 'One material of a work order: what it needs, what it has used and what is missing.',
  icon: 'list',
  sharingModel: 'controlled_by_parent',
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['item', 'still_needed_quantity', 'reserved_quantity', 'required_quantity', 'used_quantity', 'owed_quantity', 'warehouse'],
  fieldGroups: [
    {
      key: 'material',
      label: 'Material',
      fields: ['work_order', 'line_number', 'item', 'item_code', 'base_quantity', 'waste_percent', 'how_taken', 'operation', 'warehouse'],
    },
    {
      key: 'quantities',
      label: 'Quantities',
      fields: [
        'planned_quantity', 'required_quantity', 'issued_quantity', 'returned_quantity', 'taken_quantity', 'used_quantity', 'owed_quantity', 'still_needed_quantity',
        'reserved_quantity', 'more_than_planned_quantity', 'released',
      ],
    },
  ],
  fields: {
    // An issue picks its lines by this, and what is bought or made for a material shows it.
    name: { type: 'formula', label: 'Name', returnType: 'text', expression: F`record.item.name + ' · ' + string(record.line_number) + ' · ' + record.work_order.order_number` },
    work_order: {
      type: 'master_detail',
      label: 'Work Order',
      reference: 'erp_work_order',
      required: true,
      deleteBehavior: 'cascade',
      inlineEdit: 'grid',
      inlineTitle: 'Materials',
      inlineColumns: [
        { name: 'item', width: 160 },
        { name: 'base_quantity', width: 110 },
        { name: 'waste_percent', width: 90 },
        { name: 'how_taken', width: 140 },
        { name: 'operation', width: 160 },
        { name: 'warehouse', width: 140 },
      ],
      relatedListTitle: 'Materials',
      relatedListColumns: ['line_number', 'item', 'planned_quantity', 'used_quantity', 'still_needed_quantity', 'reserved_quantity', 'owed_quantity', 'how_taken', 'operation', 'warehouse'],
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
      relatedList: false,
    },
    item_code: { type: 'formula', label: 'Item Code', returnType: 'text', expression: F`record.item.code` },
    base_quantity: { ...madeQuantity('Quantity', "In the item's base unit, for the quantity that the bill of materials makes."), required: true, min: 0 },
    base_unit: storedBaseUnit,
    waste_percent: wastePercent,
    how_taken: howTaken,
    operation: {
      type: 'lookup',
      label: 'Operation',
      reference: 'erp_work_order_operation',
      deleteBehavior: 'restrict',
      dependsOn: ['work_order'],
      relatedListTitle: 'Materials',
      relatedListColumns: ['line_number', 'item', 'required_quantity', 'used_quantity', 'still_needed_quantity', 'owed_quantity'],
      inlineHelpText: 'The operation that uses it. Left empty, it is the first one that is reported.',
    },
    warehouse: {
      type: 'lookup',
      label: 'Warehouse',
      reference: 'erp_warehouse',
      deleteBehavior: 'restrict',
      descriptionField: 'code',
      lookupFilters: [{ field: 'active', operator: 'eq', value: true }],
      relatedList: false,
      inlineHelpText: "Left empty, it becomes the order's warehouse for materials.",
    },
    planned_quantity: countedQuantity('Planned', 'What the order would need as it stands now, with waste.'),
    required_quantity: countedQuantity('Required', 'What was planned when the order was last released. Zero for a material that nobody planned.'),
    issued_quantity: countedQuantity('Issued', 'What was handed out.'),
    returned_quantity: countedQuantity('Returned', 'What was brought back.'),
    taken_quantity: countedQuantity('Taken', 'What reports took by themselves.'),
    used_quantity: countedQuantity('Used', 'Issued and taken, less what was brought back.'),
    owed_quantity: countedQuantity('Owed', 'What was used for the pieces that are reported, but not in the stock when they were. The next report takes it.'),
    still_needed_quantity: countedQuantity('Still Needed', 'What the order still takes. Zero while it is finished or cancelled.'),
    reserved_quantity: countedQuantity('Reserved', 'The part of what is still needed for which stock is held in the warehouse of the material.'),
    more_than_planned_quantity: countedQuantity('More Than Planned', 'What was used beyond what is required, or taken beyond what the reported pieces need.'),
    // Whether the material was part of the order when that was released. Never read from what is required, which can be zero then too (rules 106 and 107).
    released: { type: 'boolean', label: 'Released', readonly: true, defaultValue: false },
    finished_on: finishedOn,
  },
  validations: [atMostFiveDecimals('base_quantity', 'Line {{ record.line_number }}: the quantity')],
  indexes: [
    { fields: ['work_order', 'line_number'] },
    { fields: ['item', 'warehouse'] },
    { fields: ['warehouse'] }, // rule 11
    { fields: ['operation'] },
    { fields: ['owed_quantity'] }, // Home: orders that owe materials
    { fields: ['finished_on'] }, // used against planned
  ],
});
