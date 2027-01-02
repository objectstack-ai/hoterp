import { F, P, cel } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { corrections, replaces } from './corrects.js';
import { madeQuantity, storedBaseUnit } from './making.js';
import { POSTED_CLOSED_STATES, forBodies, postedAt, postedStatus } from './order-lines.js';
import { atMostFiveDecimals } from './quantity.js';

/** Materials handed out for a work order, or brought back from it. Closed as a stock movement is. */
export const MaterialIssue = ObjectSchema.create({
  name: 'erp_material_issue',
  label: 'Issue or Return',
  pluralLabel: 'Issues and Returns',
  description: 'Materials that are handed out for a work order, or brought back from it.',
  icon: 'package-open',
  color: 'orange',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'issue_number',
  stageField: false,
  pinOverview: false, // see src/pages/lines.ts
  closedStates: POSTED_CLOSED_STATES,
  // A phone shows the first three after the number, but only where a list declares no columns: a card follows the columns of its list.
  highlightFields: ['issue_number', 'kind', 'status', 'work_order', 'issue_date', 'warehouse', 'reverses'],
  searchableFields: ['issue_number', 'note'],
  enable: { files: true, clone: false },
  relatedLists: [
    { list: 'erp_material_issue_line', label: 'Lines', columns: ['line_number', 'item', 'batch', 'shelf', 'quantity', 'base_quantity', 'material', 'hold'] },
    { list: 'erp_material_issue', label: 'Reversed By' },
    '*',
  ],
  fieldGroups: [
    { key: 'issue', label: 'Issue or Return', fields: ['issue_number', 'status', 'kind', 'work_order', 'issue_date', 'warehouse', 'work_order_operation', 'pieces_quantity', 'supplier_name', 'supplier_address', 'purchase_orders', 'reverses', 'corrects', 'corrected_by', 'posted_at', 'note', 'on_shelves'] },
    {
      key: 'lines',
      label: 'Lines',
      relatedList: 'erp_material_issue_line',
      // In the order of the work, and narrow enough that barcode, item and quantity are on a phone together.
      formColumns: [
        { name: 'scanned_barcode', width: 120 },
        { name: 'item', width: 140 },
        { name: 'quantity', width: 90 },
        { name: 'unit', width: 110 },
        { name: 'batch', width: 140 },
        { name: 'shelf', width: 140 },
        { name: 'material', width: 160 },
      ],
    },
  ],
  fields: {
    issue_number: { type: 'autonumber', label: 'Number', autonumberFormat: 'MI-{000000}' },
    status: postedStatus,
    posted_at: postedAt,
    kind: {
      type: 'select',
      label: 'Kind',
      required: true,
      defaultValue: 'issue',
      options: [
        { value: 'issue', label: 'Issue', color: 'blue' },
        { value: 'return', label: 'Return', color: 'green' },
      ],
    },
    work_order: {
      type: 'lookup',
      label: 'Work Order',
      reference: 'erp_work_order',
      required: true,
      deleteBehavior: 'restrict',
      descriptionField: 'due_on',
      lookupFilters: [{ field: 'status', operator: 'eq', value: 'released' }],
    },
    issue_date: { type: 'date', label: 'Date', required: true, defaultValue: cel`today()`, inlineHelpText: 'The day the materials moved. It may be earlier than today, not later.' },
    // For the button Fill In (rule 385 of docs/stages/07/design.md).
    on_shelves: { type: 'formula', label: 'Warehouse Has Shelves', returnType: 'boolean', hidden: true, expression: F`record.warehouse.?has_shelves.orValue(false)` },
    warehouse: {
      type: 'lookup',
      label: 'Warehouse',
      reference: 'erp_warehouse',
      required: true,
      deleteBehavior: 'restrict',
      descriptionField: 'code',
      lookupFilters: [{ field: 'active', operator: 'eq', value: true }],
      relatedList: false,
    },
    // Stage 5B, rule 274 of docs/stages/05/design.md: what goes to the supplier of an outside operation, or comes back from there as it was.
    work_order_operation: {
      type: 'lookup',
      label: 'For Operation',
      reference: 'erp_work_order_operation',
      deleteBehavior: 'restrict', // rule 279
      dependsOn: ['work_order'],
      lookupFilters: [{ field: 'service', operator: 'ne', value: null }],
      inlineHelpText: 'Only for outside work: the operation that the supplier does.',
    },
    pieces_quantity: {
      ...madeQuantity('Pieces', 'Pieces of the work order that go to the supplier with this issue, or come back with this return.'),
      min: 0,
      visibleWhen: P`has(record.work_order_operation) && record.work_order_operation != null`,
    },
    // Three texts for the shipping note: whoever posts an issue need not read suppliers or purchase orders. Written when it is saved, and again when it is posted.
    supplier_name: { type: 'text', label: 'Supplier', maxLength: 255, readonly: true, visibleWhen: P`has(record.supplier_name) && record.supplier_name != null` },
    supplier_address: {
      type: 'textarea', label: 'Goes To', maxLength: 1000, readonly: true, inlineHelpText: "The supplier's delivery address, or else its billing address.",
      visibleWhen: P`has(record.supplier_address) && record.supplier_address != null`,
    },
    purchase_orders: { type: 'text', label: 'Purchase Orders', maxLength: 255, readonly: true, visibleWhen: P`has(record.purchase_orders) && record.purchase_orders != null` },
    base_unit: storedBaseUnit,
    note: { type: 'textarea', label: 'Note', maxLength: 2000 },
    reverses: {
      type: 'lookup',
      label: 'Reverses',
      reference: 'erp_material_issue',
      readonly: true,
      deleteBehavior: 'restrict',
      visibleWhen: P`has(record.reverses) && record.reverses != null`,
    },
    ...corrections('erp_material_issue'),
    ...replaces('issue_number', ['supplier_name']),
    ...forBodies,
  },
  validations: [atMostFiveDecimals('pieces_quantity', 'The number of pieces')],
  indexes: [{ fields: ['status', 'issue_date'] }, { fields: ['work_order', 'status'] }, { fields: ['work_order_operation', 'status'] }],
});
