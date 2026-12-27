import { defineView } from '@objectstack/spec';

const data = { provider: 'object' as const, object: 'erp_sales_price' };
const columns = [
  { field: 'item', link: true },
  { field: 'customer' },
  { field: 'unit' },
  { field: 'price' },
  { field: 'currency' }, // the last one that a phone shows
  { field: 'item_code' },
  { field: 'valid_from' },
];
const sort = [{ field: 'item_code', order: 'asc' as const }, { field: 'valid_from', order: 'desc' as const }];

export const SalesPriceViews = defineView({
  list: { label: 'All Prices', type: 'grid', data, columns, sort },
  listViews: {
    everybody: { label: 'For Everybody', type: 'grid', data, columns, sort, filter: [{ field: 'customer', operator: 'is_null' }] },
  },
});
