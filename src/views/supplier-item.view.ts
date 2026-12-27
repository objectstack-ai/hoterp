import { defineView } from '@objectstack/spec';

const data = { provider: 'object' as const, object: 'erp_supplier_item' };
const columns = [
  { field: 'item', link: true },
  { field: 'supplier' },
  { field: 'supplier_code' },
  { field: 'unit' },
  { field: 'price' }, // the last one that a phone shows
  { field: 'currency' },
  { field: 'item_code' },
  { field: 'received_without_inspection' },
];
const sort = [{ field: 'item_code', order: 'asc' as const }];

export const SupplierItemViews = defineView({
  list: { label: 'All Supplier Items', type: 'grid', data, columns, sort },
});
