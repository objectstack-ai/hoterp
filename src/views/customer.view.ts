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
    // Rule 85 of docs/stages/03/design.md. How near anybody is to the limit, the button Credit Limits works out.
    on_hold: {
      label: 'On Hold', type: 'grid', data, columns: [{ field: 'code', link: true }, { field: 'name' }, { field: 'credit_limit' }, { field: 'contact_person' }, { field: 'phone' }],
      filter: [{ field: 'on_hold', operator: 'equals', value: true }], sort: [{ field: 'code', order: 'asc' }],
    },
  },
});
