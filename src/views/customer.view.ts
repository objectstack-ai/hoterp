import { defineView } from '@objectstack/spec';

export const CustomerViews = defineView({
  list: {
    label: 'All Customers',
    type: 'grid',
    data: { provider: 'object', object: 'erp_customer' },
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
