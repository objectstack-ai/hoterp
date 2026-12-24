import { defineView } from '@objectstack/spec';

const data = { provider: 'object' as const, object: 'erp_customer_address' };
const columns = [
  { field: 'name', link: true },
  { field: 'customer' },
  { field: 'address' },
  { field: 'contact_person' },
  { field: 'phone' },
  { field: 'active' },
];
const sort = [{ field: 'name', order: 'asc' as const }];

export const CustomerAddressViews = defineView({
  list: { label: 'All Addresses', type: 'grid', data, columns, sort },
});
