import { defineView } from '@objectstack/spec';

const data = { provider: 'object' as const, object: 'erp_production_report' };
const columns = [
  { field: 'report_number', link: true },
  { field: 'work_order' },
  { field: 'operation' },
  { field: 'good_quantity' },
  { field: 'scrapped_quantity' },
  { field: 'minutes' },
  { field: 'person' },
  { field: 'report_date' },
  { field: 'status' },
];
const sort = [{ field: 'report_number', order: 'desc' as const }];
const draft = { field: 'status', operator: 'equals' as const, value: 'draft' };

export const ProductionReportViews = defineView({
  list: { label: 'All Production Reports', type: 'grid', data, columns, sort },
  listViews: {
    // Rule 119: who has started and has not reported yet. *Stop* is in the menu of the row.
    being_worked_on: {
      label: 'Being Worked On',
      type: 'grid',
      data,
      columns: [{ field: 'operation', link: true }, { field: 'person' }, { field: 'started_at' }, { field: 'work_order' }, { field: 'product' }],
      sort: [{ field: 'started_at', order: 'asc' }],
      filter: [draft, { field: 'started_at', operator: 'is_not_null' }],
    },
    drafts: { label: 'Drafts', type: 'grid', data, columns, sort, filter: [draft, { field: 'started_at', operator: 'is_null' }] },
  },
});

/** No menu opens it: *Sees Costs* finds it on the report. */
export const ProductionReportCostViews = defineView({
  list: {
    label: 'All Report Costs',
    type: 'grid',
    data: { provider: 'object', object: 'erp_production_report_cost' },
    columns: [{ field: 'report', link: true }, { field: 'hourly_rate' }],
    sort: [{ field: 'created_at', order: 'desc' }],
  },
});
