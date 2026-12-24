import { ObjectSchema } from '@objectstack/spec/data';
import { planOfOperation } from './quality-fields.js';
import { countedQuantity, operationFields, storedBaseUnit, operationValidations } from './making.js';

/** *Ready* and *left to do* are stored, and so are the order's product and due date, because a list filters and sorts by its own fields only: *To Do* is a list of these. */
export const WorkOrderOperation = ObjectSchema.create({
  name: 'erp_work_order_operation',
  label: 'Work Order Operation',
  pluralLabel: 'Work Order Operations',
  description: 'One step of a work order, with what lies in front of it and what is done.',
  icon: 'list-checks',
  sharingModel: 'controlled_by_parent',
  ownership: 'none',
  nameField: 'title',
  highlightFields: ['work_order', 'product', 'ready_quantity', 'left_to_do_quantity', 'due_on', 'work_center'],
  searchableFields: ['name'],
  enable: { files: true },
  fieldGroups: [
    {
      key: 'operation',
      label: 'Operation',
      fields: ['work_order', 'operation_number', 'name', 'work_center', 'product', 'due_on', 'setup_minutes', 'minutes', 'planned_minutes', 'reported', 'instructions', 'bill_operation'],
    },
    {
      key: 'progress',
      label: 'Progress',
      fields: ['ready_quantity', 'left_to_do_quantity', 'good_quantity', 'scrapped_quantity', 'minutes_reported', 'released'],
    },
  ],
  fields: {
    work_order: {
      type: 'master_detail',
      label: 'Work Order',
      reference: 'erp_work_order',
      required: true,
      deleteBehavior: 'cascade',
      inlineEdit: 'grid',
      inlineTitle: 'Operations',
      // `autofill: false`: the grid would copy the name of the work center into that of the operation.
      inlineColumns: [
        { name: 'operation_number', width: 80 },
        { name: 'name', width: 160 },
        { name: 'work_center', width: 150, autofill: false },
        { name: 'setup_minutes', width: 90 },
        { name: 'minutes', width: 90 },
        { name: 'reported', width: 90 },
        { name: 'instructions', width: 220 },
      ],
      relatedListTitle: 'Operations',
      relatedListColumns: ['title', 'work_center', 'good_quantity', 'scrapped_quantity', 'ready_quantity', 'left_to_do_quantity', 'planned_minutes', 'minutes_reported'],
    },
    ...operationFields,
    work_center: {
      type: 'lookup',
      label: 'Work Center',
      reference: 'erp_work_center',
      deleteBehavior: 'restrict',
      descriptionField: 'code',
      lookupFilters: [{ field: 'active', operator: 'eq', value: true }],
      relatedListTitle: 'Operations',
      relatedListColumns: ['title', 'work_order', 'ready_quantity', 'left_to_do_quantity', 'due_on'],
    },
    planned_minutes: { type: 'number', label: 'Planned Minutes', scale: 0, readonly: true, defaultValue: 0, inlineHelpText: 'Setup and work for the quantity of the order.' },
    product: { type: 'lookup', label: 'Product', reference: 'erp_item', readonly: true, deleteBehavior: 'restrict', relatedList: false, descriptionField: 'code', inlineHelpText: 'From the order.' },
    due_on: { type: 'date', label: 'Due On', readonly: true, inlineHelpText: 'From the order.' },
    good_quantity: countedQuantity('Good', 'The pieces it passed on.'),
    scrapped_quantity: countedQuantity('Scrapped', 'The pieces it lost.'),
    minutes_reported: { type: 'number', label: 'Minutes Reported', scale: 0, readonly: true, defaultValue: 0 },
    ready_quantity: countedQuantity('Ready', 'What lies in front of it and can be done now.'),
    left_to_do_quantity: countedQuantity('Left to Do', 'What it still has to pass on for the order to be made in full.'),
    // The bill's operation it was copied from, whose drawings it shows.
    bill_operation: {
      type: 'lookup',
      label: 'Copied From',
      reference: 'erp_bill_of_materials_operation',
      readonly: true,
      deleteBehavior: 'set_null',
      relatedList: false,
    },
    released: { type: 'boolean', label: 'Released', readonly: true, defaultValue: false, inlineHelpText: 'Was part of the order when that was released.' },
    base_unit: storedBaseUnit,
    // Rule 210: good pieces that it has reported and not passed on yet. Part 6Q-2 writes and shows them.
    inspection_plan: planOfOperation,
    to_inspect_quantity: { ...countedQuantity('To Inspect'), hidden: true },
    held_quantity: { ...countedQuantity('Held'), hidden: true },
  },
  validations: operationValidations,
  indexes: [
    { fields: ['work_order', 'operation_number'] },
    { fields: ['work_center', 'due_on'] },
    { fields: ['ready_quantity', 'due_on'] }, // To Do
  ],
});
