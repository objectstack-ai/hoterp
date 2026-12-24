import { defineView } from '@objectstack/spec';

const data = { provider: 'object' as const, object: 'erp_customer' };
const columns = [
  { field: 'code', link: true },
  { field: 'name' },
  { field: 'contact_person' },
  { field: 'phone' },
  { field: 'email' },
  { field: 'currency' },
];

export const CustomerViews = defineView({
  list: {
    label: 'Active Customers',
    type: 'grid',
    data,
    columns,
    filter: [{ field: 'active', operator: 'equals', value: true }],
    sort: [{ field: 'code', order: 'asc' }],
  },
  listViews: {
    all: { label: 'All Customers', type: 'grid', data, columns: [...columns, { field: 'active' }], sort: [{ field: 'code', order: 'asc' }] },
  },
});
