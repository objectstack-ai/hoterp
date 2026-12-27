import { defineView, P } from '@objectstack/spec';

const data = { provider: 'object' as const, object: 'erp_maintenance_job' };
const columns = [
  { field: 'job_number', link: true },
  { field: 'subject' },
  { field: 'equipment' },
  { field: 'status' },
  { field: 'machine_stands_still' },
  { field: 'overdue' },
  { field: 'planned_for' },
  { field: 'due_on' },
  { field: 'due_run' },
  { field: 'waiting_for' },
  { field: 'assigned_to' },
];
const without = (...fields: string[]) => columns.filter(({ field }) => !fields.includes(field));
const unfinished = { field: 'status', operator: 'in' as const, value: ['open', 'in_progress'] };
/** Standing still first, then overdue, then by the day somebody means to do it. */
const mostUrgent = [
  { field: 'machine_stands_still', order: 'desc' as const },
  { field: 'overdue', order: 'desc' as const },
  { field: 'planned_for', order: 'asc' as const },
];
/** The colour says why a job is at the top. */
const conditionalFormatting = [
  { condition: P`record.machine_stands_still == true`, style: { backgroundColor: 'rgba(239, 68, 68, 0.12)' } },
  { condition: P`record.overdue == true`, style: { backgroundColor: 'rgba(245, 158, 11, 0.14)' } },
];
const filters = { element: 'dropdown' as const, fields: [{ field: 'status' }, { field: 'kind' }, { field: 'equipment' }, { field: 'assigned_to' }, { field: 'waiting_for' }] };

export const MaintenanceJobViews = defineView({
  list: { label: 'All Maintenance Jobs', type: 'grid', data, columns, userFilters: filters, sort: [{ field: 'job_number', order: 'desc' }] },
  listViews: {
    mine: {
      label: 'My Maintenance Jobs',
      type: 'grid',
      data,
      // On a phone: what, on which machine, and whether it has begun. The heading below says what makes it urgent.
      columns: ['subject', 'equipment', 'status', 'machine_stands_still', 'overdue', 'planned_for', 'waiting_for', 'job_number'].map((field) => ({ field, link: field === 'subject' })),
      filter: [unfinished, { field: 'assigned_to', operator: 'equals', value: '{current_user_id}' }],
      sort: mostUrgent, conditionalFormatting,
      // The heading says on a phone what the colour says on a computer: cards have none (objectstack-ai/objectstack#44867).
      grouping: { fields: [{ field: 'machine_stands_still', order: 'desc' }] },
    },
    unfinished: { label: 'Not Finished', type: 'grid', data, columns, filter: [unfinished], userFilters: filters, sort: mostUrgent, conditionalFormatting },
    repairs: {
      label: 'Open Repairs', type: 'grid', data, columns, filter: [unfinished, { field: 'kind', operator: 'equals', value: 'repair' }], userFilters: filters, sort: mostUrgent, conditionalFormatting,
    },
    overdue: {
      label: 'Overdue', type: 'grid', data, columns: without('overdue'), filter: [unfinished, { field: 'overdue', operator: 'equals', value: true }], userFilters: filters, sort: mostUrgent, conditionalFormatting,
    },
    calendar: {
      label: 'Calendar',
      type: 'calendar',
      data,
      columns: without('machine_stands_still', 'waiting_for', 'due_run'),
      filter: [{ field: 'status', operator: 'not_equals', value: 'cancelled' }],
      userFilters: { element: 'dropdown', fields: [{ field: 'assigned_to' }, { field: 'equipment' }] },
      calendar: { startDateField: 'planned_for', titleField: 'subject', colorField: 'status' },
    },
  },
});
