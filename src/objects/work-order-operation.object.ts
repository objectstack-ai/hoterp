import { ObjectSchema } from '@objectstack/spec/data';
import { countedQuantity, finishedOn, operationFields, storedBaseUnit, operationValidations } from './making.js';

/** *Ready* and *left to do* are stored, and so are the order's product and due date, because a list filters and sorts by its own fields only: *To Do* is a list of these. */
export const WorkOrderOperation = ObjectSchema.create({
  name: 'erp_work_order_operation',
  label: 'Work Order Operation',
  pluralLabel: 'Work Order Operations',
  description: 'One step of a work order, with what lies in front of it and what is done.',
  icon: 'list-checks',
  sharingModel: 'controlled_by_parent',
  // The quality manager sets the plan of an operation, and changes nothing of the order. Who writes what is in the permission sets.
  sharing: { controlledByParent: { writeRequiresMasterRead: true } },
  ownership: 'none',
  nameField: 'title',
  highlightFields: ['work_order', 'product', 'ready_quantity', 'left_to_do_quantity', 'due_on', 'work_center'],
  searchableFields: ['name'],
  enable: { files: true },
  relatedLists: [
    { list: 'erp_production_report', columns: ['report_number', 'status', 'report_date', 'good_quantity', 'scrapped_quantity', 'minutes', 'person'] },
    { list: 'erp_work_order_material', label: 'Materials', columns: ['line_number', 'item', 'required_quantity', 'used_quantity', 'still_needed_quantity', 'owed_quantity'] },
  ],
  fieldGroups: [
    {
      key: 'operation',
      label: 'Operation',
      fields: ['work_order', 'operation_number', 'name', 'work_center', 'product', 'due_on', 'setup_minutes', 'minutes', 'planned_minutes', 'reported', 'plan', 'instructions', 'bill_operation'],
    },
    {
      key: 'progress',
      label: 'Progress',
      fields: ['ready_quantity', 'left_to_do_quantity', 'good_quantity', 'to_inspect_quantity', 'held_quantity', 'scrapped_quantity', 'minutes_reported', 'released'],
    },
  ],
  fields: {
    work_order: {
      type: 'master_detail',
      label: 'Work Order',
      reference: 'erp_work_order',
      required: true,
      deleteBehavior: 'cascade',
    },
    ...operationFields,
    work_center: {
      type: 'lookup',
      label: 'Work Center',
      reference: 'erp_work_center',
      deleteBehavior: 'restrict',
      descriptionField: 'code',
      lookupFilters: [{ field: 'active', operator: 'eq', value: true }],
    },
    planned_minutes: { type: 'number', label: 'Planned Minutes', scale: 0, readonly: true, defaultValue: 0, inlineHelpText: 'Setup and work for the quantity of the order.' },
    product: { type: 'lookup', label: 'Product', reference: 'erp_item', readonly: true, deleteBehavior: 'restrict', relatedList: false, descriptionField: 'code', inlineHelpText: 'From the order.' },
    due_on: { type: 'date', label: 'Due On', readonly: true, inlineHelpText: 'From the order.' },
    good_quantity: countedQuantity('Good', 'The pieces it made that were not scrapped.'),
    scrapped_quantity: countedQuantity('Scrapped', 'The pieces it lost.'),
    // Rule 210 of docs/stages/06-quality/design.md: of its good pieces, those that the next operation does not get yet.
    to_inspect_quantity: countedQuantity('To Inspect', 'Good pieces that wait for their inspection. The next operation does not get them yet.'),
    held_quantity: countedQuantity('Held', 'Good pieces that were rejected, until somebody has decided about them.'),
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
    finished_on: finishedOn,
    base_unit: storedBaseUnit,
  },
  validations: operationValidations,
  indexes: [
    { fields: ['work_order', 'operation_number'] },
    { fields: ['work_center', 'due_on'] },
    { fields: ['ready_quantity', 'due_on'] }, // To Do
    { fields: ['finished_on'] }, // used against planned
    { fields: ['plan'] }, // who is inspected by a plan (rule 201 of docs/stages/06-quality/design.md)
  ],
});
