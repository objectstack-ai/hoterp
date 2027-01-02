import { F, P, cel } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { approvalFields, approvalGroup } from './approval-fields.js';
import { corrections, replaces } from './corrects.js';
import { QUALITY_LISTS } from './quality-fields.js';
import { ISSUE_REASONS, OTHER_REASON, RECEIPT_REASONS } from './stock-reasons.js';

/** Rule 173: parts taken for a machine, and those brought back. The hook of the movement empties both fields on any other one. */
const FOR_A_MACHINE = P`has(record.movement_type) && has(record.reason) && ((record.movement_type == 'issue' && record.reason == 'own_use') || (record.movement_type == 'receipt' && record.reason == 'brought_back'))`;

/**
 * Goods that come in, go out or change warehouse. The status is written by the actions only, and `closedStates` closes a
 * posted movement, a reversed one and a reversal together with their lines.
 */
export const StockMovement = ObjectSchema.create({
  name: 'erp_stock_movement',
  label: 'Stock Movement',
  pluralLabel: 'Stock Movements',
  description: 'A receipt, an issue or a transfer of stock.',
  icon: 'arrow-left-right',
  color: 'blue',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'movement_number',
  stageField: false,
  pinOverview: false, // see src/pages/lines.ts
  closedStates: { status: ['posted', 'reversed', 'reversal'] },
  // A phone shows the first three after the number, but only where a list declares no columns: a card follows the columns of its list.
  highlightFields: ['movement_number', 'movement_type', 'status', 'reverses', 'reason', 'movement_date'],
  searchableFields: ['movement_number', 'party_document_number', 'note'],
  enable: { files: true, clone: false, approvalsVisibleToReaders: true }, // our own Copy brings the lines along,
  fieldGroups: [
    {
      key: 'movement',
      label: 'Movement',
      fields: ['movement_number', 'status', 'movement_type', 'reason', 'movement_date', 'from_warehouse', 'to_warehouse', 'equipment', 'maintenance_job', 'line_count', 'reverses', 'corrects', 'corrected_by', 'goods_at', 'on_shelves', 'slip_with_shelves'],
    },
    {
      key: 'lines',
      label: 'Lines',
      relatedList: 'erp_stock_movement_line',
      // In the order of the work, and narrow enough that barcode, item and quantity are on a phone together.
      formColumns: [
        { name: 'scanned_barcode', width: 120 },
        { name: 'item', width: 140 },
        { name: 'quantity', width: 90 },
        { name: 'unit', width: 110 },
        { name: 'batch', width: 140 },
        { name: 'shelf', width: 140 },
        { name: 'to_shelf', width: 140 },
        { name: 'unit_cost', width: 100 },
      ],
    },
    { key: 'party', label: 'Supplier or Customer', fields: ['supplier', 'customer', 'party_document_number', 'note'] },
    approvalGroup,
  ],
  relatedLists: [
    { list: 'erp_stock_movement_line', label: 'Lines', columns: ['line_number', 'item', 'batch', 'quantity', 'base_quantity', 'unit_cost'] },
    ...QUALITY_LISTS,
    { list: 'erp_stock_movement', label: 'Reversed By' },
    '*',
  ],
  fields: {
    movement_number: { type: 'autonumber', label: 'Number', autonumberFormat: 'SM-{000000}' },
    status: {
      type: 'select',
      label: 'Status',
      readonly: true,
      defaultValue: 'draft',
      options: [
        { value: 'draft', label: 'Draft', color: 'gray' },
        { value: 'posted', label: 'Posted', color: 'green' },
        { value: 'reversed', label: 'Reversed', color: 'orange' },
        { value: 'reversal', label: 'Reversal', color: 'yellow' },
      ],
    },
    movement_type: {
      type: 'select',
      label: 'Type',
      required: true,
      options: [
        { value: 'receipt', label: 'Receipt', color: 'green' },
        { value: 'issue', label: 'Issue', color: 'blue' },
        { value: 'transfer', label: 'Transfer', color: 'purple' },
      ],
    },
    reason: {
      type: 'select',
      label: 'Reason',
      dependsOn: ['movement_type'],
      visibleWhen: P`has(record.movement_type) && record.movement_type in ['receipt', 'issue']`,
      requiredWhen: P`has(record.movement_type) && record.movement_type in ['receipt', 'issue']`,
      inlineHelpText: 'Opening stock, found, scrap and other correct what the system holds, so only a manager posts them. Other needs a note.',
      options: [
        ...RECEIPT_REASONS.map((reason) => ({
          ...reason,
          visibleWhen: P`has(record.movement_type) && record.movement_type == 'receipt'`,
        })),
        ...ISSUE_REASONS.map((reason) => ({
          ...reason,
          visibleWhen: P`has(record.movement_type) && record.movement_type == 'issue'`,
        })),
        { ...OTHER_REASON, visibleWhen: P`has(record.movement_type) && record.movement_type in ['receipt', 'issue']` },
      ],
    },
    movement_date: {
      type: 'date',
      label: 'Date',
      required: true,
      defaultValue: cel`today()`,
      inlineHelpText: 'The day the goods moved. It may be earlier than today, not later.',
    },
    // For the button Fill In (rule 385 of docs/stages/07/design.md).
    on_shelves: { type: 'formula', label: 'Warehouse Has Shelves', returnType: 'boolean', hidden: true, expression: F`record.from_warehouse.?has_shelves.orValue(false)` },
    // Whether the slip has the column *shelf*.
    slip_with_shelves: { type: 'formula', label: 'Slip With Shelves', returnType: 'boolean', hidden: true, expression: F`record.from_warehouse.?has_shelves.orValue(false) || record.to_warehouse.?has_shelves.orValue(false)` },
    from_warehouse: {
      type: 'lookup',
      label: 'From Warehouse',
      reference: 'erp_warehouse',
      deleteBehavior: 'restrict',
      descriptionField: 'code',
      lookupFilters: [{ field: 'active', operator: 'eq', value: true }],
      visibleWhen: P`has(record.movement_type) && record.movement_type in ['issue', 'transfer']`,
      requiredWhen: P`has(record.movement_type) && record.movement_type in ['issue', 'transfer']`,
    },
    to_warehouse: {
      type: 'lookup',
      label: 'To Warehouse',
      reference: 'erp_warehouse',
      deleteBehavior: 'restrict',
      descriptionField: 'code',
      lookupFilters: [{ field: 'active', operator: 'eq', value: true }],
      visibleWhen: P`has(record.movement_type) && record.movement_type in ['receipt', 'transfer']`,
      requiredWhen: P`has(record.movement_type) && record.movement_type in ['receipt', 'transfer']`,
    },
    // The warehouse of the line's *shelf*: on a receipt the one that the goods come into.
    goods_at: { type: 'formula', label: 'Goods At', returnType: 'text', hidden: true, expression: F`record.movement_type == 'receipt' ? record.to_warehouse : record.from_warehouse` },
    supplier: {
      type: 'lookup',
      label: 'Supplier',
      reference: 'erp_supplier',
      deleteBehavior: 'restrict',
      descriptionField: 'code',
      lookupFilters: [{ field: 'active', operator: 'eq', value: true }],
      visibleWhen: P`has(record.movement_type) && record.movement_type in ['receipt', 'issue']`,
    },
    customer: {
      type: 'lookup',
      label: 'Customer',
      reference: 'erp_customer',
      deleteBehavior: 'restrict',
      descriptionField: 'code',
      lookupFilters: [{ field: 'active', operator: 'eq', value: true }],
      visibleWhen: P`has(record.movement_type) && record.movement_type in ['receipt', 'issue']`,
    },
    party_document_number: {
      type: 'text',
      label: 'Their Document Number',
      maxLength: 100,
      inlineHelpText: "The number on the supplier's delivery note or the customer's order.",
      visibleWhen: P`has(record.movement_type) && record.movement_type in ['receipt', 'issue']`,
    },
    equipment: {
      type: 'lookup',
      label: 'Machine',
      reference: 'erp_equipment',
      deleteBehavior: 'restrict',
      descriptionField: 'code',
      visibleWhen: FOR_A_MACHINE,
      inlineHelpText: 'The machine these parts are for. With a job, it becomes the machine of the job.',
    },
    maintenance_job: {
      type: 'lookup',
      label: 'Maintenance Job',
      reference: 'erp_maintenance_job',
      deleteBehavior: 'restrict',
      descriptionField: 'subject',
      visibleWhen: FOR_A_MACHINE,
      inlineHelpText: 'The job these parts are for. It may be done already.',
    },
    note: { type: 'textarea', label: 'Note', maxLength: 2000, inlineHelpText: 'With the reason Other, say what happened: such a movement is not posted without a note.' },
    // Written by Post as its last write, and by Reverse on the reversal: the hook of src/hooks/costs.hook.ts waits for it, and what is valued has its order from it.
    posted_at: { type: 'datetime', label: 'Posted At', readonly: true, hidden: true },
    // The window of the button names it: rule 345 of docs/stages/07/design.md.
    line_count: { type: 'summary', label: 'Number of Lines', summaryOperations: { object: 'erp_stock_movement_line', function: 'count' } },
    // The highest number a line has had. The line hook gives a new line the next one.
    last_line_number: { type: 'number', label: 'Last Line', scale: 0, defaultValue: 0, readonly: true, hidden: true },
    // For the bodies that post. A body is not told what day it is where the company is, but a formula knows.
    today: { type: 'formula', label: 'Today', returnType: 'date', expression: F`today()`, hidden: true },
    reverses: {
      type: 'lookup',
      label: 'Reverses',
      reference: 'erp_stock_movement',
      readonly: true,
      deleteBehavior: 'restrict',
      visibleWhen: P`has(record.reverses) && record.reverses != null`,
    },
    ...corrections('erp_stock_movement'),
    ...replaces('movement_number', ['supplier', 'customer']),
    ...approvalFields(),
  },
  // The options of `reason` are checked when it is written, not when only the type changes.
  validations: [
    ...[
      { type: 'receipt', reasons: [...RECEIPT_REASONS, OTHER_REASON] },
      { type: 'issue', reasons: [...ISSUE_REASONS, OTHER_REASON] },
    ].map(({ type, reasons }) => ({
      name: `erp_reason_of_${type}`,
      type: 'script' as const,
      condition: `record.movement_type == '${type}' && record.reason != null && !(record.reason in [${reasons.map(({ value }) => `'${value}'`).join(', ')}])`,
      message: `This is not a reason for ${type === 'issue' ? 'an issue' : 'a receipt'}. Choose another one.`,
    })),
  ],
  indexes: [{ fields: ['status', 'movement_date'] }, { fields: ['reverses'] }, { fields: ['equipment'] }, { fields: ['maintenance_job'] }],
});
