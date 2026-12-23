import { defineView } from '@objectstack/spec';

export const StockBalanceViews = defineView({
  list: {
    label: 'On Hand',
    type: 'grid',
    data: { provider: 'object', object: 'erp_stock_balance' },
    columns: [
      { field: 'item', link: true },
      { field: 'warehouse' },
      { field: 'batch' },
      { field: 'expires_on' },
      { field: 'on_hand' },
      { field: 'unit' },
    ],
    filter: [{ field: 'on_hand', operator: 'not_equals', value: 0 }],
    userFilters: { element: 'dropdown', fields: [{ field: 'item' }, { field: 'warehouse' }] },
    userActions: { editInline: false },
  },
});
