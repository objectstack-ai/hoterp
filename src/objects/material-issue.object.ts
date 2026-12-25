import { P, cel } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { POSTED_CLOSED_STATES, forBodies, postedAt, postedStatus } from './order-lines.js';

/** Materials handed out for a work order, or brought back from it. Closed as a stock movement is. */
export const MaterialIssue = ObjectSchema.create({
  name: 'erp_material_issue',
  label: 'Issue or Return',
  pluralLabel: 'Issues and Returns',
  description: 'Materials that are handed out for a work order, or brought back from it.',
  icon: 'package-open',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'issue_number',
  stageField: false,
  pinOverview: false, // see src/pages/lines.ts
  closedStates: POSTED_CLOSED_STATES,
  // A phone shows the first three after the number.
  highlightFields: ['issue_number', 'kind', 'status', 'work_order', 'issue_date', 'warehouse', 'reverses'],
  searchableFields: ['issue_number', 'note'],
  enable: { files: true, clone: false },
  relatedLists: [
    { list: 'erp_material_issue_line', label: 'Lines', columns: ['line_number', 'item', 'batch', 'quantity', 'base_quantity', 'material'] },
    { list: 'erp_material_issue', label: 'Reversed By' },
    '*',
  ],
  fieldGroups: [
    { key: 'issue', label: 'Issue or Return', fields: ['issue_number', 'status', 'kind', 'work_order', 'issue_date', 'warehouse', 'reverses', 'posted_at', 'note'] },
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
    note: { type: 'textarea', label: 'Note', maxLength: 2000 },
    reverses: {
      type: 'lookup',
      label: 'Reverses',
      reference: 'erp_material_issue',
      readonly: true,
      deleteBehavior: 'restrict',
      visibleWhen: P`has(record.reverses) && record.reverses != null`,
    },
    ...forBodies,
  },
  indexes: [{ fields: ['status', 'issue_date'] }, { fields: ['work_order', 'status'] }],
});
