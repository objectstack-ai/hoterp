import { F, P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { activePlan, cameInWith, goods, goodsQuantity, INSPECTION_CLOSED_STATES, KEPT_BY_THE_SYSTEM, madeAt, source, whereTheyStand } from './quality-fields.js';

const DONE = P`has(record.status) && record.status == 'done'`;

/**
 * Goods that somebody has to look at before anybody uses them. A posting makes it, or an action; nobody enters one by hand, and it is never deleted. All that
 * decides something is `readonly`, so only an action writes it. While it is not finished an inspector writes the note and where the goods stand.
 */
export const Inspection = ObjectSchema.create({
  name: 'erp_inspection',
  label: 'Inspection',
  pluralLabel: 'Inspections',
  description: 'Goods that wait until somebody has inspected them, and what was found.',
  icon: 'search-check',
  color: 'blue',
  ...KEPT_BY_THE_SYSTEM,
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'inspection_number',
  stageField: false,
  closedStates: INSPECTION_CLOSED_STATES,
  // A phone shows the first three after the number, but only where a list declares no columns: a card follows the columns of its list. Which goods, where to go, and whether somebody has begun.
  highlightFields: ['inspection_number', 'item', 'place', 'status', 'quantity', 'batch', 'inspector'],
  searchableFields: ['inspection_number', 'source_document_number'],
  relatedLists: ['erp_hold'],
  pinOverview: false, // see src/pages/lines.ts
  enable: { files: true, clone: false },
  fieldGroups: [
    {
      key: 'inspection',
      label: 'Inspection',
      fields: ['inspection_number', 'status', 'kind', 'item', 'quantity', 'place', 'warehouse', 'batch', 'shelf', 'plan', 'look_at_quantity', 'where_they_stand', 'inspector', 'note'],
    },
    {
      key: 'checks',
      label: 'Checks',
      relatedList: 'erp_inspection_check',
      tableColumns: ['line_number', 'what', 'piece', 'value', 'result', 'lowest', 'highest', 'unit', 'device_needed', 'device', 'note'],
      // What, value and result are on a phone together. ⛔ No picture: what is typed while one is sent is lost in this table, so it is taken on the page of the row
      // (docs/stages/06-quality/trials.md).
      formColumns: [
        { name: 'what', width: 150 },
        { name: 'value', width: 90 },
        { name: 'result', width: 120 },
        { name: 'piece', width: 70 },
        { name: 'lowest', width: 90 },
        { name: 'highest', width: 90 },
        { name: 'unit', width: 80 },
        { name: 'device', width: 150, autofill: false },
        { name: 'note', width: 180 },
      ],
    },
    { key: 'result', label: 'Result', fields: ['accepted_quantity', 'rejected_quantity', 'not_ok_quantity', 'ledger_row', 'started_at', 'finished_at'] },
    { key: 'origin', label: 'Origin', fields: ['source_document_number', 'source_line_number', 'source_line', 'source_reversed', 'hold', 'supplier', 'customer', 'work_order', 'operation'] },
  ],
  fields: {
    inspection_number: { type: 'autonumber', label: 'Number', autonumberFormat: 'IN-{000000}' },
    status: {
      type: 'select',
      label: 'Status',
      readonly: true,
      defaultValue: 'open',
      options: [
        { value: 'open', label: 'Open', color: 'blue' },
        { value: 'in_progress', label: 'In Progress', color: 'yellow' },
        { value: 'done', label: 'Done', color: 'green' },
        { value: 'cancelled', label: 'Cancelled', color: 'gray' },
      ],
    },
    kind: {
      type: 'select',
      label: 'Kind',
      required: true,
      readonly: true,
      defaultValue: 'in_stock',
      options: [
        { value: 'received', label: 'Received', color: 'blue' },
        { value: 'returned_by_customer', label: 'Returned by Customer', color: 'orange' },
        { value: 'made', label: 'Made', color: 'purple' },
        { value: 'in_stock', label: 'In Stock', color: 'gray' },
      ],
    },
    ...goods,
    quantity: { ...goodsQuantity('Quantity'), required: true },
    customer: { type: 'lookup', label: 'Customer', reference: 'erp_customer', readonly: true, deleteBehavior: 'restrict', descriptionField: 'code' },
    ...madeAt,
    ...source,
    // The hold that sent the goods back to be inspected again (rule 213). Such an inspection does not count for the supplier (rule 219).
    hold: { type: 'lookup', label: 'Inspected Again From', reference: 'erp_hold', readonly: true, deleteBehavior: 'restrict' },
    plan: { ...activePlan, label: 'Plan', required: true, readonly: true },
    look_at_quantity: goodsQuantity('To Look At', 'How much to take out and look at. It decides nothing.'),
    where_they_stand: whereTheyStand,
    place: {
      type: 'formula',
      label: 'Place',
      returnType: 'text',
      // The nearest first, because a phone cuts it off at the end: where they stand, the operation and its order, or the warehouse.
      expression: F`(record.where_they_stand == null ? '' : record.where_they_stand) + (record.where_they_stand != null && record.where_they_stand != '' && (record.operation.?name.orValue('') != '' || record.warehouse.?name.orValue('') != '') ? ' · ' : '') + (record.operation.?name.orValue('') != '' ? string(record.operation.operation_number) + ' · ' + record.operation.name + ' · ' + record.work_order.?order_number.orValue('') : record.warehouse.?name.orValue(''))`,
    },
    inspector: { type: 'user', label: 'Inspector', reference: 'sys_user', readonly: true, deleteBehavior: 'set_null' },
    started_at: { type: 'datetime', label: 'Started', readonly: true },
    finished_at: { type: 'datetime', label: 'Finished', readonly: true },
    accepted_quantity: { ...goodsQuantity('Accepted'), visibleWhen: DONE },
    rejected_quantity: { ...goodsQuantity('Rejected'), visibleWhen: DONE },
    // Rule 219: what was rejected, less what was good after all.
    not_ok_quantity: { ...goodsQuantity('Not OK in the End', 'What was rejected, less what turned out to be good after all.'), visibleWhen: DONE },
    ledger_row: cameInWith,
    source_reversed: { type: 'boolean', label: 'Source Reversed', readonly: true, defaultValue: false, inlineHelpText: 'The document the goods came with was reversed, so this does not count for the supplier.' },
    note: { type: 'textarea', label: 'Note', maxLength: 5000 },
  },
  // Also for an action: whatever starts, finishes or cancels one, what is done or cancelled stays so.
  validations: [
    {
      name: 'erp_status_of_inspection',
      type: 'state_machine',
      field: 'status',
      events: ['update'],
      transitions: { open: ['in_progress', 'done', 'cancelled'], in_progress: ['open', 'done', 'cancelled'], done: [], cancelled: [] },
      message: '{{ record.inspection_number }} is done or cancelled, and stays so.',
    },
  ],
  indexes: [
    { fields: ['status', 'inspection_number'] }, // To Inspect
    { fields: ['item', 'warehouse', 'status'] }, // who waits for these goods (rule 204)
    { fields: ['source_record'] }, // reversing (rule 216)
    { fields: ['hold'] },
    { fields: ['plan', 'status'] },
    { fields: ['batch'] },
    { fields: ['work_order', 'status'] }, // pieces that wait at an operation (rule 211)
    { fields: ['supplier', 'finished_at'] },
  ],
});
