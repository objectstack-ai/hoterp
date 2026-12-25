import { defineView } from '@objectstack/spec';

const data = { provider: 'object' as const, object: 'erp_work_order_material' };
const columns = [
  { field: 'work_order', link: true },
  { field: 'line_number' },
  { field: 'item' },
  { field: 'planned_quantity' },
  { field: 'used_quantity' },
  { field: 'still_needed_quantity' },
  { field: 'reserved_quantity' },
  { field: 'owed_quantity' },
  { field: 'warehouse' },
];

/** The materials on an order's page take their order from the first. No menu opens it. */
export const WorkOrderMaterialViews = defineView({
  list: { label: 'All Materials', type: 'grid', data, columns, sort: [{ field: 'line_number', order: 'asc' }] },
  listViews: {
    owed: { label: 'Owed', type: 'grid', data, columns, sort: [{ field: 'line_number', order: 'asc' }], filter: [{ field: 'owed_quantity', operator: 'greater_than', value: 0 }] },
  },
});
