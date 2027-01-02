import { defineView } from '@objectstack/spec';

const data = { provider: 'object' as const, object: 'erp_inspection' };
/** A card on a phone shows the first three after the number: which goods, where to go, and whether somebody has begun. */
const columns = [
  { field: 'inspection_number', link: true },
  { field: 'item' },
  { field: 'place' },
  { field: 'status' },
  { field: 'quantity' },
  { field: 'kind' },
  { field: 'warehouse' },
  // Of pieces in the workshop, which are in no warehouse yet.
  { field: 'work_order' },
  { field: 'operation' },
  { field: 'batch' },
  { field: 'supplier' },
  { field: 'plan' },
  { field: 'look_at_quantity' },
  { field: 'inspector' },
  // Export writes the number alone, and only the columns that are shown.
  { field: 'unit' },
];
const filters = (...fields: string[]) => ({ element: 'dropdown' as const, fields: fields.map((field) => ({ field })) });
const accept = {
  name: 'erp_accept_inspections', operation: 'custom' as const, execution: 'aggregate' as const, requiredPermissions: ['erp_inspect_goods'], label: 'Accept', icon: 'check-check',
  confirmText: 'Accept {{ count }} inspections, with nothing rejected? This cannot be undone. An inspection with checks to fill in is left alone.',
};

export const InspectionViews = defineView({
  list: {
    label: 'All Inspections',
    type: 'grid',
    data,
    columns: [...columns.slice(0, 5), { field: 'accepted_quantity' }, { field: 'rejected_quantity' }, { field: 'finished_at' }, ...columns.slice(5)],
    userFilters: filters('status', 'kind', 'item', 'warehouse', 'supplier'),
    sort: [{ field: 'inspection_number', order: 'desc' }],
    userActions: { editInline: false },
    bulkActionDefs: [accept],
  },
  listViews: {
    to_inspect: {
      label: 'To Inspect',
      type: 'grid',
      data,
      columns,
      filter: [{ field: 'status', operator: 'in', value: ['open', 'in_progress'] }],
      userFilters: filters('kind', 'warehouse', 'supplier'),
      sort: [{ field: 'inspection_number', order: 'asc' }], // oldest first
      userActions: { editInline: false },
      bulkActionDefs: [accept],
    },
  },
});
