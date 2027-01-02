import { defineView } from '@objectstack/spec';

const data = { provider: 'object' as const, object: 'erp_stock_balance' };
/** Rule 386 of docs/stages/07/design.md. It runs once for all ticked rows. */
const PUT_AWAY = { name: 'erp_put_away', operation: 'custom' as const, execution: 'aggregate' as const, requiredPermissions: ['erp_enter_stock'], label: 'Put Away', icon: 'archive' };

export const StockBalanceViews = defineView({
  list: {
    label: 'On Hand',
    type: 'grid',
    data,
    columns: [
      { field: 'item', link: true, width: 260 },
      { field: 'warehouse' },
      { field: 'batch' },
      { field: 'expires_on' },
      // A phone shows the columns up to this one, and the shelf in the name. The item no wider than that, so that long names do not push the quantity off a screen of 1280.
      { field: 'on_hand' },
      { field: 'shelf' },
      { field: 'item_code' },
      { field: 'usable_here' },
      { field: 'waiting' },
      { field: 'held' },
      { field: 'batch_blocked' },
      // The quantity shows its unit. Export writes the number alone, and the columns of the view, hidden ones too.
      { field: 'unit', hidden: true },
    ],
    filter: [{ field: 'on_hand', operator: 'not_equals', value: 0 }],
    userFilters: { element: 'dropdown', fields: [{ field: 'item' }, { field: 'warehouse' }] },
    sort: [{ field: 'item_code', order: 'asc' }],
    // No search box: it would look in the row's own texts only and find no item. The filter *Item* does.
    userActions: { editInline: false, search: false },
  },
  listViews: {
    not_on_a_shelf: {
      label: 'Not on a Shelf',
      type: 'grid',
      data,
      columns: [
        { field: 'item', link: true, width: 260 }, { field: 'warehouse' }, { field: 'batch' }, { field: 'on_hand' }, { field: 'item_code' }, { field: 'usable_here' }, { field: 'waiting' }, { field: 'held' },
        { field: 'unit', hidden: true },
      ],
      filter: [{ field: 'on_hand', operator: 'greater_than', value: 0 }, { field: 'shelf', operator: 'is_null' }, { field: 'warehouse.has_shelves', operator: 'equals', value: true }],
      userFilters: { element: 'dropdown', fields: [{ field: 'item' }, { field: 'warehouse' }] },
      sort: [{ field: 'item_code', order: 'asc' }],
      userActions: { editInline: false, search: false },
      bulkActionDefs: [PUT_AWAY],
    },
  },
});
