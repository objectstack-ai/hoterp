import { P, cel } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { madeQuantity, storedBaseUnit } from './making.js';
import { POSTED_CLOSED_STATES, forBodies, postedAt, postedStatus } from './order-lines.js';
import { QUALITY_LISTS } from './quality-fields.js';
import { atMostFiveDecimals } from './quantity.js';

/** Why pieces were lost, on a report and on the receipt line of outside work. */
export const scrapReasons = [
  { value: 'material', label: 'Material', color: 'orange' },
  { value: 'machine', label: 'Machine', color: 'red' },
  { value: 'work', label: 'Work', color: 'yellow' },
  { value: 'other', label: 'Other', color: 'gray' },
];

/** What was made at one operation of a work order. A draft with a start is somebody at work (rule 119). Closed as a stock movement is. */
export const ProductionReport = ObjectSchema.create({
  name: 'erp_production_report',
  label: 'Production Report',
  pluralLabel: 'Production Reports',
  description: 'Good and scrapped pieces, and the minutes they took, at one operation of a work order.',
  icon: 'clipboard-check',
  color: 'green',
  sharingModel: 'public_read', // a person edits what they entered, and Production everybody's (src/security/permission-sets.ts)
  ownership: 'none',
  nameField: 'report_number',
  stageField: false,
  closedStates: POSTED_CLOSED_STATES,
  // A phone shows the first three after the number, but only where a list declares no columns: a card follows the columns of its list.
  highlightFields: ['report_number', 'work_order', 'operation', 'good_quantity', 'scrapped_quantity', 'status', 'report_date', 'reverses'],
  searchableFields: ['report_number', 'batch_number', 'done_by', 'note'],
  enable: { files: true, clone: false },
  relatedLists: [...QUALITY_LISTS, { list: 'erp_production_report_cost', label: 'Cost', columns: ['hourly_rate'] }],
  fieldGroups: [
    {
      key: 'report',
      label: 'Report',
      fields: [
        'report_number', 'status', 'work_order', 'operation', 'product', 'report_date', 'good_quantity', 'scrapped_quantity', 'scrap_reason', 'minutes', 'batch_number', 'batch',
        'report_anyway', 'reverses', 'product_warehouse', 'receipt_line',
      ],
    },
    { key: 'who', label: 'Who and When', fields: ['person', 'done_by', 'started_at', 'posted_at', 'note'] },
  ],
  fields: {
    report_number: { type: 'autonumber', label: 'Number', autonumberFormat: 'RP-{000000}' },
    status: postedStatus,
    posted_at: postedAt,
    work_order: {
      type: 'lookup',
      label: 'Work Order',
      reference: 'erp_work_order',
      required: true,
      deleteBehavior: 'restrict',
      descriptionField: 'due_on',
      lookupFilters: [{ field: 'status', operator: 'eq', value: 'released' }],
    },
    operation: {
      type: 'lookup',
      label: 'Operation',
      reference: 'erp_work_order_operation',
      required: true,
      deleteBehavior: 'restrict',
      dependsOn: ['work_order'],
      lookupFilters: [{ field: 'reported', operator: 'eq', value: true }],
    },
    product: { type: 'lookup', label: 'Product', reference: 'erp_item', readonly: true, deleteBehavior: 'restrict', relatedList: false, descriptionField: 'code', inlineHelpText: 'From the order.' },
    report_date: { type: 'date', label: 'Date', required: true, defaultValue: cel`today()`, inlineHelpText: 'The day the work was done. It may be earlier than today, not later.' },
    good_quantity: { ...madeQuantity('Good', 'Pieces that go on to the next operation, or into stock after the last one.'), min: 0, defaultValue: 0 },
    scrapped_quantity: { ...madeQuantity('Scrapped', 'Pieces that were lost. They have used their materials as well.'), min: 0, defaultValue: 0 },
    scrap_reason: {
      type: 'select',
      label: 'Reason for the Scrap',
      options: scrapReasons,
      visibleWhen: P`has(record.scrapped_quantity) && record.scrapped_quantity != null && record.scrapped_quantity > 0`,
    },
    minutes: { type: 'number', label: 'Minutes', scale: 0, min: 0, inlineHelpText: 'Left empty, it is the time since Start.' },
    started_at: { type: 'datetime', label: 'Started', readonly: true },
    person: { type: 'user', label: 'Reported By', readonly: true, deleteBehavior: 'set_null' },
    done_by: { type: 'text', label: 'Done By', maxLength: 200, inlineHelpText: 'Who did the work, if it was somebody else, such as a person without a login.' },
    batch_number: {
      type: 'text',
      label: 'Batch Number',
      maxLength: 100,
      inlineHelpText: "For the last operation of a product that is kept in batches. Left empty, it is the work order's number.",
    },
    batch: { type: 'lookup', label: 'Batch', reference: 'erp_batch', readonly: true, deleteBehavior: 'restrict', descriptionField: 'expires_on', relatedList: false, inlineHelpText: 'The batch the pieces came into.' },
    report_anyway: {
      type: 'boolean',
      label: 'Report Anyway',
      defaultValue: false,
      inlineHelpText: 'Take what is there of the materials, although the stock does not have all of them. The order owes the rest, and the next report takes it.',
    },
    note: { type: 'textarea', label: 'Note', maxLength: 2000 },
    reverses: {
      type: 'lookup',
      label: 'Reverses',
      reference: 'erp_production_report',
      readonly: true,
      deleteBehavior: 'restrict',
      visibleWhen: P`has(record.reverses) && record.reverses != null`,
    },
    // Stage 5B. Empty on what was reported before there was this field: then it is the order's (rule 117).
    product_warehouse: {
      type: 'lookup',
      label: 'Warehouse',
      reference: 'erp_warehouse',
      readonly: true,
      deleteBehavior: 'restrict',
      descriptionField: 'code',
      relatedList: false,
      visibleWhen: P`has(record.product_warehouse) && record.product_warehouse != null`,
      inlineHelpText: 'Where the good pieces came in.',
    },
    receipt_line: {
      type: 'lookup',
      label: 'Receipt Line',
      reference: 'erp_purchase_receipt_line',
      readonly: true,
      deleteBehavior: 'restrict',
      relatedList: false,
      visibleWhen: P`has(record.receipt_line) && record.receipt_line != null`,
      inlineHelpText: 'The purchase receipt that made this report.',
    },
    // Operation and person while the draft is a started one, and nothing otherwise: nobody has two at one operation (rule 119).
    started_key: { type: 'text', label: 'Started Key', readonly: true, hidden: true, maxLength: 200 },
    base_unit: storedBaseUnit,
    today: forBodies.today,
  },
  validations: [atMostFiveDecimals('good_quantity', 'The good quantity'), atMostFiveDecimals('scrapped_quantity', 'The scrapped quantity')],
  indexes: [
    { fields: ['status', 'report_date'] },
    { fields: ['work_order', 'status'] },
    { fields: ['operation', 'status'] },
    { fields: ['batch'] }, // What Is in It
    { fields: ['receipt_line'] },
    { fields: ['started_key'], unique: 'organization' },
  ],
});
