import { P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { goods, goodsQuantity, INSPECTION_CLOSED_STATES, madeAt, source, whereTheyStand } from './quality-fields.js';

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
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'inspection_number',
  stageField: false,
  closedStates: INSPECTION_CLOSED_STATES,
  // A phone shows the first three after the number.
  highlightFields: ['inspection_number', 'item', 'quantity', 'status', 'where_they_stand', 'warehouse', 'batch', 'inspector'],
  searchableFields: ['inspection_number', 'source_document_number'],
  relatedLists: ['erp_hold'],
  pinOverview: false, // see src/pages/lines.ts
  enable: { files: true, clone: false },
  fieldGroups: [
    {
      key: 'inspection',
      label: 'Inspection',
      fields: ['inspection_number', 'status', 'kind', 'item', 'quantity', 'warehouse', 'batch', 'plan', 'look_at_quantity', 'where_they_stand', 'inspector', 'note'],
    },
    { key: 'checks', label: 'Checks', relatedList: 'erp_inspection_check' },
    { key: 'result', label: 'Result', fields: ['accepted_quantity', 'rejected_quantity', 'not_ok_quantity', 'started_at', 'finished_at'] },
    { key: 'origin', label: 'Origin', fields: ['source_document_number', 'source_line_number', 'source_reversed', 'hold', 'supplier', 'customer', 'work_order', 'operation'] },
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
    hold: { type: 'lookup', label: 'Inspected Again From', reference: 'erp_hold', readonly: true, deleteBehavior: 'restrict', relatedListTitle: 'Second Inspections' },
    plan: { type: 'lookup', label: 'Plan', reference: 'erp_inspection_plan', required: true, readonly: true, deleteBehavior: 'restrict' },
    look_at_quantity: goodsQuantity('To Look At', 'How much to take out and look at. It decides nothing.'),
    where_they_stand: whereTheyStand,
    inspector: { type: 'user', label: 'Inspector', reference: 'sys_user', readonly: true, deleteBehavior: 'set_null' },
    started_at: { type: 'datetime', label: 'Started', readonly: true },
    finished_at: { type: 'datetime', label: 'Finished', readonly: true },
    accepted_quantity: { ...goodsQuantity('Accepted'), visibleWhen: DONE },
    rejected_quantity: { ...goodsQuantity('Rejected'), visibleWhen: DONE },
    // Rule 219: what was rejected, less what was good after all.
    not_ok_quantity: { ...goodsQuantity('Not OK in the End', 'What was rejected, less what turned out to be good after all.'), visibleWhen: DONE },
    source_reversed: { type: 'boolean', label: 'Source Reversed', readonly: true, defaultValue: false, inlineHelpText: 'The document the goods came with was reversed, so this does not count for the supplier.' },
    note: { type: 'textarea', label: 'Note', maxLength: 5000 },
  },
  indexes: [
    { fields: ['status', 'inspection_number'] }, // To Inspect
    { fields: ['item', 'warehouse', 'status'] }, // who waits for these goods (rule 204)
    { fields: ['source_record'] }, // reversing (rule 216)
    { fields: ['hold'] },
    { fields: ['plan', 'status'] },
    { fields: ['batch'] },
    { fields: ['supplier', 'finished_at'] },
  ],
});
