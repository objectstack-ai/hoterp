import { defineView } from '@objectstack/spec';

const data = { provider: 'object' as const, object: 'erp_supplier' };
const columns = [
  { field: 'code', link: true },
  { field: 'name' },
  { field: 'contact_person' },
  { field: 'phone' },
  { field: 'email' },
  { field: 'currency' },
];

export const SupplierViews = defineView({
  list: {
    label: 'Active Suppliers',
    type: 'grid',
    data,
    columns,
    filter: [{ field: 'active', operator: 'equals', value: true }],
    sort: [{ field: 'code', order: 'asc' }],
  },
  listViews: {
    all: { label: 'All Suppliers', type: 'grid', data, columns: [...columns, { field: 'active' }], sort: [{ field: 'code', order: 'asc' }] },
  },
});
