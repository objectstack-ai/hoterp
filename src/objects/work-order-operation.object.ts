import { P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { MADE_ON_ITS_DOCUMENT } from './lines.js';
import { countedQuantity, finishedOn, operationFields, storedBaseUnit, operationValidations } from './making.js';
import { PIECES_LISTS } from './quality-fields.js';

/** Also of one that is done in the house by now, while a purchase order from before has something open for it: rule 278 of docs/stages/05/design.md. */
const OUTSIDE_OR_ON_ORDER = P`(has(record.service) && record.service != null) || (has(record.on_order_quantity) && record.on_order_quantity != null && record.on_order_quantity > 0)`;

/** *Ready* and *left to do* are stored, and so are the order's product and due date, because a list filters and sorts by its own fields only: *To Do* is a list of these. */
export const WorkOrderOperation = ObjectSchema.create({
  name: 'erp_work_order_operation',
  label: 'Work Order Operation',
  pluralLabel: 'Work Order Operations',
  description: 'One step of a work order, with what lies in front of it and what is done.',
  icon: 'list-checks',
  color: 'pink',
  sharingModel: 'controlled_by_parent',
  ...MADE_ON_ITS_DOCUMENT,
  // The quality manager sets the plan of an operation, and changes nothing of the order. Who writes what is in the permission sets.
  sharing: { controlledByParent: { writeRequiresMasterRead: true } },
  ownership: 'none',
  nameField: 'title',
  highlightFields: ['work_order', 'product', 'ready_quantity', 'left_to_do_quantity', 'due_on', 'work_center'],
  searchableFields: ['name'],
  enable: { files: true },
  relatedLists: [
    ...PIECES_LISTS,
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
      fields: ['work_order', 'operation_number', 'name', 'work_center', 'product', 'due_on', 'setup_minutes', 'minutes', 'planned_minutes', 'reported', 'plan', 'instructions', 'bill_operation'],
    },
    {
      key: 'progress',
      label: 'Progress',
      fields: ['ready_quantity', 'left_to_do_quantity', 'good_quantity', 'to_inspect_quantity', 'held_quantity', 'scrapped_quantity', 'minutes_reported', 'released'],
    },
    // Stage 5B: src/outside/.
    { key: 'outside', label: 'Outside Work', fields: [
        'service', 'supplier', 'supplier_name', 'on_order_quantity', 'expected_on', 'to_order_quantity', 'not_needed_quantity', 'sent_quantity', 'at_supplier_quantity', 'at_supplier_since', 'materials_out', 'to_send_quantity', 'something_to_send',
      ] },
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
    // Stage 5B, rules 271 to 279 and *Words used here* of docs/stages/05/design.md. Only actions and hooks write the numbers, dates and the name: `numbersOf` in
    // src/production/order-numbers.ts works out the numbers that follow from *on order* and *sent*, because a list filters by a value and not by another field.
    supplier: {
      type: 'lookup',
      label: 'Supplier',
      reference: 'erp_supplier',
      deleteBehavior: 'restrict',
      descriptionField: 'code',
      lookupFilters: [{ field: 'active', operator: 'eq', value: true }],
      relatedList: false,
      inlineHelpText: 'Who does this operation. Choosing the service or the work center fills in the supplier of the work center, or none if it has none.',
    },
    supplier_name: {
      type: 'text',
      label: "Supplier's Name",
      readonly: true,
      maxLength: 255,
      visibleWhen: P`has(record.service) && record.service != null`,
      inlineHelpText: 'For those who read work orders and not suppliers. Lists sort by it.',
    },
    on_order_quantity: { ...countedQuantity('On Order', 'What is still open for it on purchase orders.'), visibleWhen: OUTSIDE_OR_ON_ORDER },
    sent_quantity: {
      ...countedQuantity('Sent', 'The pieces that went to the supplier, less those that came back as they were.'), visibleWhen: P`has(record.service) && record.service != null`,
    },
    at_supplier_quantity: { ...countedQuantity('At the Supplier', 'What was sent, less what is done.'), visibleWhen: P`has(record.service) && record.service != null` },
    at_supplier_since: {
      type: 'date', label: 'At the Supplier Since', readonly: true, inlineHelpText: 'The day of the earliest issue of which pieces are still there.', visibleWhen: P`has(record.service) && record.service != null`,
    },
    materials_out: {
      type: 'text', label: 'Materials Out', readonly: true, maxLength: 1000, inlineHelpText: 'Materials that were handed out for it, less what was brought back.',
      visibleWhen: P`has(record.service) && record.service != null`,
    },
    to_order_quantity: { ...countedQuantity('To Order', 'What is left to do and not on order yet.'), visibleWhen: P`has(record.service) && record.service != null` },
    to_send_quantity: { ...countedQuantity('To Send', 'What is ready and not at the supplier yet.'), visibleWhen: P`has(record.service) && record.service != null` },
    something_to_send: {
      type: 'boolean', label: 'Something to Send', readonly: true, defaultValue: false, inlineHelpText: 'Pieces or materials can go to the supplier.', visibleWhen: P`has(record.service) && record.service != null`,
    },
    not_needed_quantity: { ...countedQuantity('Not Needed', 'What is on order beyond what is left to do.'), visibleWhen: OUTSIDE_OR_ON_ORDER },
    expected_on: {
      type: 'date', label: 'Expected On', readonly: true, inlineHelpText: 'The earliest date on the purchase orders that have something open for it.', visibleWhen: OUTSIDE_OR_ON_ORDER,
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
    { fields: ['service', 'released'] }, // Outside Work, and rule 279
    { fields: ['supplier'] }, // rule 279
  ],
});
