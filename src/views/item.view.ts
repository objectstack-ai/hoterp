import { defineView } from '@objectstack/spec';

const data = { provider: 'object' as const, object: 'erp_item' };
const columns = [
  { field: 'code', link: true },
  { field: 'name' },
  { field: 'item_group' },
  { field: 'base_unit' },
  { field: 'batch_tracked' },
  { field: 'barcode' },
];

export const ItemViews = defineView({
  list: {
    label: 'Active Items',
    type: 'grid',
    data,
    columns,
    filter: [{ field: 'active', operator: 'equals', value: true }],
    sort: [{ field: 'code', order: 'asc' }],
  },
  listViews: {
    all: { label: 'All Items', type: 'grid', data, columns: [...columns, { field: 'active' }], sort: [{ field: 'code', order: 'asc' }] },
  },
});
