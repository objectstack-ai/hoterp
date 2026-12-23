import { defineView } from '@objectstack/spec';

export const WarehouseViews = defineView({
  list: {
    label: 'All Warehouses',
    type: 'grid',
    data: { provider: 'object', object: 'erp_warehouse' },
    columns: [
      { field: 'code', link: true },
      { field: 'name' },
      { field: 'keeper' },
      { field: 'active' },
    ],
    sort: [{ field: 'code', order: 'asc' }],
  },
});
