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
    // Rule 95a of docs/stages/03/design.md.
    payments_on_hold: {
      label: 'Payments on Hold', type: 'grid', data,
      columns: [{ field: 'code', link: true }, { field: 'name' }, { field: 'payments_held_because' }, { field: 'payments_held_at' }, { field: 'contact_person' }, { field: 'phone' }],
      filter: [{ field: 'payments_on_hold', operator: 'equals', value: true }], sort: [{ field: 'code', order: 'asc' }],
    },
  },
});
