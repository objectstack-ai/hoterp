import { defineView } from '@objectstack/spec';
import { movementLineLists } from '../money/to-bill-lists.js';
import { buttonsOf, DELETE_TICKED } from './buttons-of-all.js';

/** No menu opens the first. The lines on a movement's page take their order from it. */
export const StockMovementLineViews = defineView({
  list: {
    label: 'All Lines',
    type: 'grid',
    data: { provider: 'object', object: 'erp_stock_movement_line' },
    columns: [
      { field: 'stock_movement', link: true },
      { field: 'line_number' },
      { field: 'item' },
      { field: 'batch' },
      { field: 'quantity' },
      { field: 'base_quantity' },
    ],
    sort: [{ field: 'line_number', order: 'asc' }],
    bulkActionDefs: [...buttonsOf(movementLineLists), DELETE_TICKED],
  },
  listViews: movementLineLists,
});
