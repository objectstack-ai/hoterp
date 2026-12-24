import { defineView } from '@objectstack/spec';

const data = { provider: 'object' as const, object: 'erp_maintenance_plan' };
const columns = [
  { field: 'name', link: true },
  { field: 'equipment' },
  { field: 'next_due_on' },
  { field: 'last_done_on' },
  { field: 'every' },
  { field: 'every_unit' },
  { field: 'technician' },
];
const filters = { element: 'dropdown' as const, fields: [{ field: 'equipment' }, { field: 'technician' }] };

/** *Coming Up*: further ahead than a job exists, only the plans show what comes. Those past their date come first, because they have the earliest. */
export const MaintenancePlanViews = defineView({
  list: { label: 'All Plans', type: 'grid', data, columns: [...columns, { field: 'active' }], userFilters: filters, sort: [{ field: 'name', order: 'asc' }] },
  listViews: {
    coming_up: {
      label: 'Coming Up',
      type: 'grid',
      data,
      columns,
      filter: [{ field: 'active', operator: 'equals', value: true }],
      userFilters: filters,
      sort: [{ field: 'next_due_on', order: 'asc' }],
      userActions: { editInline: false },
    },
  },
});
