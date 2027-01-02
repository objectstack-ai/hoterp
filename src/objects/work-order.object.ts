import { cel, P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { countedQuantity, forMaterial, madeQuantity, mayMakeMore, namesOneOfThem, storedBaseUnit } from './making.js';
import { forBodies, orderLinesToPick, reserveDaysAhead, reservesFrom } from './order-lines.js';
import { PIECES_LISTS } from './quality-fields.js';
import { atMostFiveDecimals } from './quantity.js';

/** One job in production. A released, a finished and a cancelled order are closed together with their materials and operations: Reopen it to change it (rule 107). */
export const WorkOrder = ObjectSchema.create({
  name: 'erp_work_order',
  label: 'Work Order',
  pluralLabel: 'Work Orders',
  description: 'How much of a product to make, what for it is needed, and how far it is.',
  icon: 'factory',
  color: 'blue',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'order_number',
  stageField: false,
  pinOverview: false, // see src/pages/lines.ts
  closedStates: { status: ['released', 'finished', 'cancelled'] },
  // A phone shows the first three after the number, but only where a list declares no columns: a card follows the columns of its list.
  highlightFields: ['order_number', 'product', 'status', 'open_quantity', 'due_on', 'made_quantity', 'revision'],
  searchableFields: ['order_number', 'note'],
  enable: { files: true, clone: false }, // our own Copy brings materials and operations along
  relatedLists: [
    { list: 'erp_material_issue', columns: ['issue_number', 'kind', 'status', 'issue_date', 'warehouse'] },
    { list: 'erp_production_report', columns: ['report_number', 'operation', 'status', 'report_date', 'good_quantity', 'scrapped_quantity', 'minutes', 'person'] },
    ...PIECES_LISTS,
    // Only for who holds *Sees Costs*.
    { list: 'erp_work_order_cost', label: 'Cost', columns: ['total', 'material', 'work', 'outside', 'made_value', 'in_progress', 'expected_material', 'expected_work', 'expected_outside', 'expected_quantity', 'cost_missing', 'outside_missing'] },
    { list: 'erp_outside_cost', columns: ['value_date', 'item', 'amount', 'expected', 'quantity', 'source_document_number'] },
    { list: 'erp_production_loss', columns: ['loss_date', 'kind', 'amount', 'item', 'quantity', 'source_document_number'] },
  ],
  fieldGroups: [
    {
      key: 'order',
      label: 'Order',
      fields: [
        'order_number', 'revision', 'status', 'product', 'bill', 'quantity', 'may_exceed_percent', 'start_on', 'due_on', 'material_warehouse', 'product_warehouse', 'reserve_stock', 'reserves_from', 'sales_order_line', 'work_order_material',
      ],
    },
    { key: 'progress', label: 'Progress', fields: ['to_make_quantity', 'made_quantity', 'open_quantity'] },
    {
      key: 'operations',
      label: 'Operations',
      relatedList: 'erp_work_order_operation',
      tableColumns: ['title', 'work_center', 'good_quantity', 'scrapped_quantity', 'to_inspect_quantity', 'held_quantity', 'ready_quantity', 'left_to_do_quantity', 'planned_minutes', 'minutes_reported', 'supplier'],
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
        { name: 'supplier', width: 150, autofill: false },
        { name: 'instructions', width: 220 },
      ],
    },
    {
      key: 'materials',
      label: 'Materials',
      relatedList: 'erp_work_order_material',
      tableColumns: ['line_number', 'item', 'planned_quantity', 'used_quantity', 'still_needed_quantity', 'reserved_quantity', 'owed_quantity', 'how_taken', 'operation', 'warehouse'],
      formColumns: [
        { name: 'item', width: 160 },
        { name: 'base_quantity', width: 110 },
        { name: 'waste_percent', width: 90 },
        { name: 'how_taken', width: 140 },
        { name: 'operation', width: 160 },
        { name: 'warehouse', width: 140 },
      ],
    },
    { key: 'more', label: 'More', fields: ['note', 'bill_makes', 'first_released_at', 'reopened_by', 'reopened_at', 'last_posted_on', 'finished_on'] },
  ],
  fields: {
    order_number: { type: 'autonumber', label: 'Number', autonumberFormat: 'WO-{000000}' },
    revision: { type: 'number', label: 'Revision', scale: 0, readonly: true, defaultValue: 0, inlineHelpText: 'How often the order was released.' },
    // Rule 292 of docs/stages/05/design.md: how often a purchase order for its outside work was confirmed or cancelled, or a line of one deleted. The costing job works out what that work is expected to cost anew then.
    outside_revision: { type: 'number', label: 'Outside Work Revision', scale: 0, readonly: true, hidden: true },
    first_released_at: { type: 'datetime', label: 'First Released', readonly: true },
    status: {
      type: 'select',
      label: 'Status',
      readonly: true,
      defaultValue: 'draft',
      options: [
        { value: 'draft', label: 'Draft', color: 'gray' },
        { value: 'released', label: 'Released', color: 'green' },
        { value: 'finished', label: 'Finished', color: 'blue' },
        { value: 'cancelled', label: 'Cancelled', color: 'orange' },
      ],
    },
    product: {
      type: 'lookup',
      label: 'Product',
      reference: 'erp_item',
      required: true,
      deleteBehavior: 'restrict',
      descriptionField: 'code',
      lookupFilters: [{ field: 'active', operator: 'eq', value: true }],
      relatedListFilter: { status: { $in: ['draft', 'released'] } }, // the page of an item
    },
    bill: {
      type: 'lookup',
      label: 'Bill of Materials',
      reference: 'erp_bill_of_materials',
      deleteBehavior: 'restrict',
      dependsOn: [{ field: 'product', param: 'item' }],
      lookupFilters: [{ field: 'status', operator: 'in', value: ['active', 'retired'] }],
      inlineHelpText: 'Left empty on a new order, it is the active one. Another one chosen later changes nothing until you press Load Bill of Materials.',
    },
    bill_makes: { ...madeQuantity('The Bill Makes', 'The quantities of the materials and the minutes of the operations are for this much.'), readonly: true, defaultValue: 1 },
    quantity: { ...madeQuantity('Quantity'), required: true, min: 0 },
    to_make_quantity: countedQuantity('To Make', 'The quantity when the order was last released.'),
    made_quantity: countedQuantity('Made', 'Good pieces that the last operation has reported.'),
    open_quantity: countedQuantity('Open', 'What is still to be made. Zero while the order is finished or cancelled.'),
    may_exceed_percent: {
      ...mayMakeMore,
      defaultValue: undefined, // 0 is an answer of its own
      inlineHelpText: 'How many good pieces more than ordered may be reported, in percent. Left empty on a new order, it is that of the bill of materials.',
    },
    material_warehouse: {
      type: 'lookup',
      label: 'Warehouse for Materials',
      reference: 'erp_warehouse',
      deleteBehavior: 'restrict',
      descriptionField: 'code',
      lookupFilters: [{ field: 'active', operator: 'eq', value: true }],
      relatedList: false,
      inlineHelpText: 'Where materials come from, unless a material names another warehouse. Materials that are there already keep theirs.',
    },
    product_warehouse: {
      type: 'lookup',
      label: 'Warehouse for the Product',
      reference: 'erp_warehouse',
      deleteBehavior: 'restrict',
      descriptionField: 'code',
      lookupFilters: [{ field: 'active', operator: 'eq', value: true }],
      relatedList: false,
      inlineHelpText: 'Where good pieces of the last operation come in.',
    },
    // Rule 124. Empty on an order from before materials were reserved: one that was released by then counts as *by hand*, any other as *when released*
    // (`reservesWhenReleased` in src/logic/production/materials-reserved.ts). ⛔ So its default stays an expression: a plain value would become the column's, and the
    // database would give it to every order that is there. Neither is the field required.
    reserve_stock: {
      type: 'select',
      label: 'Reserve Materials',
      defaultValue: cel`'when_released'`,
      options: [
        { value: 'when_released', label: 'When Released' },
        { value: 'by_hand', label: 'By Hand' },
      ],
      inlineHelpText: 'When released, the order takes what is free of its materials at once and the rest when its turn comes. By hand, it takes nothing until someone presses Reserve.',
    },
    reserve_days_ahead: reserveDaysAhead,
    reserves_from: {
      ...reservesFrom('Reserves Materials From', {
        waits: `record.status == 'released' && record.reserve_stock == 'when_released'`,
        day: '(record.start_on != null ? record.start_on : record.due_on != null ? dyn(isoDate(addDays(record.due_on, -int(coalesce(record.product.days_to_get_it, 0))))) : null)',
        ahead: 'record.reserve_days_ahead',
      }, 'The order is too far ahead: from this day on it takes what is free of its materials. Empty: it does so already.'),
      visibleWhen: P`has(record.reserves_from) && record.reserves_from != null`,
    },
    // Rule 126: what a report brings into the stock is reserved for that line, or for that material.
    sales_order_line: {
      type: 'lookup',
      label: 'For Sales Order Line',
      reference: 'erp_sales_order_line',
      deleteBehavior: 'set_null',
      dependsOn: [{ field: 'product', param: 'item' }],
      lookupFilters: orderLinesToPick,
      inlineHelpText: 'The order this is made for. What is made is reserved for it.',
    },
    work_order_material: {
      ...forMaterial('The material of another work order that this is made for. What is made is reserved for it.'),
      dependsOn: [{ field: 'product', param: 'item' }],
    },
    start_on: { type: 'date', label: 'Start On', inlineHelpText: 'Materials that come in go to the order that starts first.' },
    due_on: { type: 'date', label: 'Due On', inlineHelpText: 'Not before the start.' },
    finished_on: { type: 'date', label: 'Finished On', readonly: true },
    note: { type: 'textarea', label: 'Note', maxLength: 2000 },
    // Rule 115: whether an operation was added, deleted or got another number or mark since the last release, or *may make more by* has changed. Hooks set it when
    // that is saved, also when it is put back afterwards, and Release takes it off.
    changed_since_release: { type: 'boolean', label: 'Changed Since Its Last Release', readonly: true, hidden: true, defaultValue: false },
    // Who holds the job up: nothing can be reported while an order is reopened. Reopen writes them, and Release empties them.
    reopened_by: { type: 'user', label: 'Reopened By', readonly: true, deleteBehavior: 'set_null', visibleWhen: P`has(record.reopened_at) && record.reopened_at != null` },
    reopened_at: { type: 'datetime', label: 'Reopened', readonly: true, visibleWhen: P`has(record.reopened_at) && record.reopened_at != null` },
    // For *nothing posted for 14 days* on the *Production Overview*. Release and whatever posts for the order write the day they do it.
    last_posted_on: { type: 'date', label: 'Last Posted For', readonly: true, inlineHelpText: 'The day something was last posted for the order, or else the day it was released.' },
    base_unit: storedBaseUnit,
    ...forBodies,
  },
  validations: [atMostFiveDecimals('quantity', 'The quantity'), namesOneOfThem('This work order is made')],
  indexes: [
    { fields: ['status', 'due_on'] },
    { fields: ['product', 'status'] },
    { fields: ['bill'] },
    { fields: ['material_warehouse', 'status'] }, // rule 11
    { fields: ['product_warehouse', 'status'] },
    { fields: ['sales_order_line'] },
    { fields: ['work_order_material'] },
  ],
});
