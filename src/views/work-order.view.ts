import { defineView } from '@objectstack/spec';

const data = { provider: 'object' as const, object: 'erp_work_order' };
const columns = [
  { field: 'order_number', link: true },
  { field: 'product' },
  { field: 'status' },
  { field: 'open_quantity' }, // the last one that a phone shows
  { field: 'quantity' },
  { field: 'start_on' },
  { field: 'due_on' },
];
const newestFirst = [{ field: 'order_number', order: 'desc' as const }];
const dueFirst = [{ field: 'due_on', order: 'asc' as const }];
const released = { field: 'status', operator: 'equals' as const, value: 'released' };

export const WorkOrderViews = defineView({
  list: { label: 'All Work Orders', type: 'grid', data, columns, sort: newestFirst },
  listViews: {
    released: { label: 'Released', type: 'grid', data, columns, sort: dueFirst, filter: [released] },
    drafts: { label: 'Drafts', type: 'grid', data, columns, sort: newestFirst, filter: [{ field: 'status', operator: 'equals', value: 'draft' }] },
    // Nothing can be reported for them until somebody releases them again.
    reopened: {
      label: 'Being Changed',
      type: 'grid',
      data,
      columns: [{ field: 'order_number', link: true }, { field: 'product' }, { field: 'reopened_by' }, { field: 'reopened_at' }, { field: 'due_on' }],
      sort: [{ field: 'reopened_at', order: 'asc' }],
      filter: [{ field: 'status', operator: 'equals', value: 'draft' }, { field: 'reopened_at', operator: 'is_not_null' }],
    },
    // Rule 108: made in full, and finished by a person.
    ready_to_finish: { label: 'Ready to Finish', type: 'grid', data, columns, sort: dueFirst, filter: [released, { field: 'open_quantity', operator: 'equals', value: 0 }] },
  },
});
