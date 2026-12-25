import { defineView } from '@objectstack/spec';

export const StockBalanceViews = defineView({
  list: {
    label: 'On Hand',
    type: 'grid',
    data: { provider: 'object', object: 'erp_stock_balance' },
    columns: [
      { field: 'item', link: true, width: 260 },
      { field: 'item_code' },
      { field: 'warehouse' },
      // Before the batch, and the item no wider than this, so that long names do not push the quantity off a screen of 1280.
      { field: 'on_hand' },
      { field: 'usable_here' },
      { field: 'waiting' },
      { field: 'held' },
      { field: 'batch' },
      { field: 'batch_blocked' },
      { field: 'expires_on' },
      // The quantity shows its unit. Export writes the number alone, and the columns of the view, hidden ones too.
      { field: 'unit', hidden: true },
    ],
    filter: [{ field: 'on_hand', operator: 'not_equals', value: 0 }],
    userFilters: { element: 'dropdown', fields: [{ field: 'item' }, { field: 'warehouse' }] },
    sort: [{ field: 'item_code', order: 'asc' }],
    // No search box: it would look in the row's own texts only and find no item. The filter *Item* does.
    userActions: { editInline: false, search: false },
  },
});
