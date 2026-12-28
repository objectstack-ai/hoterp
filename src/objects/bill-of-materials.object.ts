import { F } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { forBodies } from './order-lines.js';
import { madeQuantity, mayMakeMore, storedBaseUnit } from './making.js';
import { storedItemCode } from './stored-item-code.js';
import { atMostFiveDecimals } from './quantity.js';

/** How a product is made. `closedStates` closes an activated bill together with its lines and operations: a change is a new version (rule 103). */
export const BillOfMaterials = ObjectSchema.create({
  name: 'erp_bill_of_materials',
  label: 'Bill of Materials',
  pluralLabel: 'Bills of Materials',
  description: 'What a product is made of, and the operations that make it.',
  icon: 'list-tree',
  color: 'teal',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'name',
  stageField: false,
  pinOverview: false, // see src/pages/lines.ts
  closedStates: { status: ['active', 'retired'] },
  highlightFields: ['item', 'version', 'status', 'makes', 'may_exceed_percent'],
  searchableFields: ['name', 'item_code', 'note'],
  enable: { files: true, clone: false }, // New Version brings lines and operations along
  relatedLists: [
    { list: 'erp_bill_of_materials_operation', label: 'Operations', columns: ['operation_number', 'name', 'work_center', 'setup_minutes', 'minutes', 'reported', 'service'] },
    { list: 'erp_bill_of_materials_line', label: 'Materials', columns: ['line_number', 'item', 'quantity', 'waste_percent', 'how_taken', 'operation'] },
    { list: 'erp_work_order', columns: ['order_number', 'status', 'quantity', 'open_quantity', 'due_on'] },
    '*',
  ],
  fieldGroups: [
    { key: 'bill', label: 'Bill of Materials', fields: ['item', 'item_code', 'version', 'status', 'makes', 'may_exceed_percent', 'note'] },
    {
      key: 'operations',
      label: 'Operations',
      relatedList: 'erp_bill_of_materials_operation',
      // `autofill: false`: the grid would copy the name of the work center into that of the operation.
      formColumns: [
        { name: 'operation_number', width: 80 },
        { name: 'name', width: 160 },
        { name: 'work_center', width: 150, autofill: false },
        { name: 'setup_minutes', width: 90 },
        { name: 'minutes', width: 90 },
        { name: 'reported', width: 90 },
        { name: 'plan', width: 150, autofill: false },
        { name: 'service', width: 150, autofill: false },
        { name: 'instructions', width: 220 },
      ],
    },
    {
      key: 'lines',
      label: 'Materials',
      relatedList: 'erp_bill_of_materials_line',
      formColumns: [
        { name: 'item', width: 160 },
        { name: 'quantity', width: 90 },
        { name: 'unit', width: 110 },
        { name: 'waste_percent', width: 90 },
        { name: 'how_taken', width: 140 },
        { name: 'operation', width: 160 },
      ],
    },
  ],
  fields: {
    // Stored, so that an import of lines and operations finds the bill by it: 'DESK · 1'. A formula is not found (docs/stages/04/trials.md).
    name: { type: 'text', label: 'Name', readonly: true, maxLength: 100, expression: F`(has(record.item_code) && record.item_code != null ? record.item_code : '') + (has(record.version) && record.version != null ? ' · ' + string(record.version) : '')` },
    item: {
      type: 'lookup',
      label: 'Product',
      reference: 'erp_item',
      required: true,
      deleteBehavior: 'restrict',
      descriptionField: 'code',
      lookupFilters: [{ field: 'active', operator: 'eq', value: true }],
    },
    item_code: storedItemCode,
    version: { type: 'number', label: 'Version', scale: 0, readonly: true, inlineHelpText: 'Counted for each product.' },
    status: {
      type: 'select',
      label: 'Status',
      readonly: true,
      defaultValue: 'draft',
      options: [
        { value: 'draft', label: 'Draft', color: 'gray' },
        { value: 'active', label: 'Active', color: 'green' },
        { value: 'retired', label: 'Retired', color: 'orange' },
      ],
    },
    makes: { ...madeQuantity('Makes', 'The quantity of the product that these materials and minutes are for.'), required: true, defaultValue: 1, min: 0 },
    may_exceed_percent: mayMakeMore,
    note: { type: 'textarea', label: 'Note', maxLength: 2000 },
    base_unit: storedBaseUnit,
    // Holds the item's id while the version is active, and nothing otherwise: no item has two active versions, whoever presses at the same moment (rule 102).
    active_key: { type: 'text', label: 'Active Key', readonly: true, hidden: true, maxLength: 100 },
    ...forBodies,
  },
  validations: [atMostFiveDecimals('makes', 'The quantity it makes')],
  indexes: [
    { fields: ['item', 'version'], unique: 'organization' },
    { fields: ['active_key'], unique: 'organization' },
    { fields: ['item_code'] },
    { fields: ['name'] },
    { fields: ['status'] },
  ],
});
