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

const release = { name: 'erp_free_material_lines', operation: 'custom' as const, execution: 'aggregate' as const, requiredPermissions: ['erp_reserve_materials'], label: 'Free Materials', icon: 'lock-open' };

/** The materials on an order's page take their order from the first. No menu opens it. *Reserved*: which orders hold the stock of an item. */
export const WorkOrderMaterialViews = defineView({
  list: { label: 'All Materials', type: 'grid', data, columns, sort: [{ field: 'line_number', order: 'asc' }] },
  listViews: {
    owed: { label: 'Owed', type: 'grid', data, columns, sort: [{ field: 'line_number', order: 'asc' }], filter: [{ field: 'owed_quantity', operator: 'greater_than', value: 0 }] },
    reserved: {
      label: 'Reserved',
      type: 'grid',
      data,
      // The item and how much first: a phone shows those.
      columns: [{ field: 'item' }, { field: 'reserved_quantity' }, { field: 'work_order', link: true }, { field: 'warehouse' }, { field: 'still_needed_quantity' }],
      filter: [{ field: 'reserved_quantity', operator: 'greater_than', value: 0 }],
      userFilters: { element: 'dropdown', fields: [{ field: 'item' }, { field: 'warehouse' }] },
      sort: [{ field: 'reserved_quantity', order: 'desc' }],
      userActions: { editInline: false },
      bulkActionDefs: [release],
    },
  },
});
