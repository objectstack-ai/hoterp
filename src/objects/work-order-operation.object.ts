import { P } from '@objectstack/spec';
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
  ownership: 'none',
  nameField: 'title',
  highlightFields: ['work_order', 'product', 'ready_quantity', 'left_to_do_quantity', 'due_on', 'work_center'],
  searchableFields: ['name'],
  enable: { files: true },
  relatedLists: [
    { list: 'erp_production_report', columns: ['report_number', 'status', 'report_date', 'good_quantity', 'scrapped_quantity', 'minutes', 'person'] },
    { list: 'erp_work_order_material', label: 'Materials', columns: ['line_number', 'item', 'required_quantity', 'used_quantity', 'still_needed_quantity', 'owed_quantity'] },
    // Stage 5B
    { list: 'erp_purchase_order_line', label: 'Purchase Orders', columns: ['purchase_order', 'supplier', 'quantity', 'open_quantity', 'expected_on'] },
    { list: 'erp_material_issue', label: 'Issues and Returns', columns: ['issue_number', 'kind', 'status', 'issue_date', 'pieces_quantity'] },
  ],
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
    // Stage 5B: src/outside/.
    { key: 'outside', label: 'Outside Work', fields: ['service', 'supplier', 'on_order_quantity', 'sent_quantity'] },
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
    // Stage 5B, rules 271 to 279 of docs/stages/05/design.md. Only actions and hooks write the two quantities.
    supplier: {
      type: 'lookup',
      label: 'Supplier',
      reference: 'erp_supplier',
      deleteBehavior: 'restrict',
      descriptionField: 'code',
      lookupFilters: [{ field: 'active', operator: 'eq', value: true }],
      relatedList: false,
      inlineHelpText: 'Who does this operation. Choosing the service or the work center fills in the supplier of the work center.',
    },
    on_order_quantity: { ...countedQuantity('On Order', 'What is still open for it on purchase orders.'), visibleWhen: P`has(record.service) && record.service != null` },
    sent_quantity: {
      ...countedQuantity('Sent', 'The pieces that went to the supplier, less those that came back as they were.'), visibleWhen: P`has(record.service) && record.service != null`,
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
    { fields: ['service', 'released'] }, // Outside Work, and rule 279
    { fields: ['supplier'] }, // rule 279
  ],
});
