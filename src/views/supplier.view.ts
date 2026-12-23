import { defineView } from '@objectstack/spec';

export const SupplierViews = defineView({
  list: {
    label: 'All Suppliers',
    type: 'grid',
    data: { provider: 'object', object: 'erp_supplier' },
    columns: [
      { field: 'code', link: true },
      { field: 'name' },
      { field: 'contact_person' },
      { field: 'phone' },
      { field: 'email' },
      { field: 'currency' },
      { field: 'active' },
    ],
    sort: [{ field: 'code', order: 'asc' }],
  },
});
