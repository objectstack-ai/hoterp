import { P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { approvalFields, approvalGroup, wentOnField } from './approval-fields.js';

/**
 * What somebody in the company needs. Whoever writes one reads and changes their own, and Purchasing reads all: so it is the one private object here, and its
 * owner is its writer. Only a draft changes. What Purchasing still sets on a submitted one goes through an action.
 */
export const PurchaseRequest = ObjectSchema.create({
  name: 'erp_purchase_request',
  label: 'Purchase Request',
  pluralLabel: 'Purchase Requests',
  description: 'What somebody needs, for Purchasing to order.',
  icon: 'hand-helping',
  color: 'purple',
  sharingModel: 'private',
  ownership: 'user',
  nameField: 'request_number',
  stageField: false,
  pinOverview: false, // see src/pages/lines.ts
  closedStates: { status: ['submitted', 'rejected', 'closed'] },
  // A phone shows the first three after the number, but only where a list declares no columns: a card follows the columns of its list.
  highlightFields: ['request_number', 'status', 'owner_id', 'note', 'created_at'],
  searchableFields: ['request_number', 'note'],
  enable: { files: true, clone: false, approvalsVisibleToReaders: true },
  relatedLists: [
    { list: 'erp_purchase_request_line', label: 'Lines', columns: ['line_number', 'item', 'description', 'quantity', 'unit', 'warehouse', 'needed_by', 'ordered_quantity', 'open_quantity'] },
    '*',
  ],
  fieldGroups: [
    { key: 'request', label: 'Request', fields: ['request_number', 'status', 'owner_id', 'line_count', 'note', 'rejection_reason'] },
    {
      key: 'lines',
      label: 'Lines',
      relatedList: 'erp_purchase_request_line',
      // As on an order: narrow enough for a phone, and nothing of the item is copied but its unit.
      formColumns: [
        { name: 'item', width: 140, autofill: false },
        { name: 'quantity', width: 90 },
        { name: 'unit', width: 110 },
        { name: 'description', width: 200 },
        { name: 'warehouse', width: 140 },
        { name: 'needed_by', width: 130 },
        { name: 'sales_order_line', width: 160, autofill: false },
        { name: 'work_order_material', width: 160, autofill: false },
      ],
    },
    approvalGroup,
  ],
  fields: {
    request_number: { type: 'autonumber', label: 'Number', autonumberFormat: 'RQ-{000000}' },
    status: {
      type: 'select',
      label: 'Status',
      readonly: true,
      defaultValue: 'draft',
      options: [
        { value: 'draft', label: 'Draft', color: 'gray' },
        { value: 'submitted', label: 'Submitted', color: 'green' },
        { value: 'rejected', label: 'Rejected', color: 'red' },
        { value: 'closed', label: 'Closed', color: 'blue' },
      ],
    },
    // The platform's own field, which decides whose request it is: whoever writes it. It does not pass to somebody else.
    owner_id: { type: 'lookup', label: 'Requested By', reference: 'sys_user', readonlyWhen: P`true` },
    note: { type: 'textarea', label: 'Note', maxLength: 2000, inlineHelpText: 'What it is for. Purchasing reads it.' },
    // Reject writes it.
    rejection_reason: {
      type: 'textarea',
      label: 'Why It Was Rejected',
      maxLength: 2000,
      readonly: true,
      visibleWhen: P`record.status == 'rejected'`,
    },
    // What the notice about it says above the reason, in the language of the company: src/hooks/purchase-request.hook.ts.
    rejection_title: { type: 'text', label: 'Notice', maxLength: 200, readonly: true, hidden: true },
    // The window of the button names it: rule 345 of docs/stages/07/design.md.
    line_count: { type: 'summary', label: 'Number of Lines', summaryOperations: { object: 'erp_purchase_request_line', function: 'count' } },
    // The highest number a line has had: src/posting/drafts.ts.
    last_line_number: { type: 'number', label: 'Last Line', scale: 0, defaultValue: 0, readonly: true, hidden: true },
    ...approvalFields(),
    ...wentOnField(),
  },
  indexes: [{ fields: ['status'] }, { fields: ['owner_id', 'status'] }],
});
