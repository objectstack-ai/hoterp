import { defineView } from '@objectstack/spec';

export const ItemGroupViews = defineView({
  list: {
    label: 'All Groups',
    type: 'grid',
    data: { provider: 'object', object: 'erp_item_group' },
    columns: [
      { field: 'name', link: true },
      { field: 'parent_group' },
      { field: 'sales_account' },
      { field: 'purchase_account' },
    ],
    sort: [{ field: 'name', order: 'asc' }],
  },
});
