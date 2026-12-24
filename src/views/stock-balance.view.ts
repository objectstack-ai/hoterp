import { defineView } from '@objectstack/spec';

export const StockBalanceViews = defineView({
  list: {
    label: 'On Hand',
    type: 'grid',
    data: { provider: 'object', object: 'erp_stock_balance' },
    columns: [
      { field: 'item', link: true },
      { field: 'item_code' },
      { field: 'warehouse' },
      { field: 'batch' },
      { field: 'expires_on' },
      { field: 'on_hand' },
    ],
    filter: [{ field: 'on_hand', operator: 'not_equals', value: 0 }],
    userFilters: { element: 'dropdown', fields: [{ field: 'item' }, { field: 'warehouse' }] },
    sort: [{ field: 'item', order: 'asc' }, { field: 'warehouse', order: 'asc' }],
    // No search box: it would look in the row's own texts only and find no item. The filter *Item* does.
    userActions: { editInline: false, search: false },
  },
});
