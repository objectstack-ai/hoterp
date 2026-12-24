import { defineView } from '@objectstack/spec';

const data = { provider: 'object' as const, object: 'erp_reorder_level' };
const columns = [
  { field: 'item', link: true },
  { field: 'item_code' },
  { field: 'warehouse' },
  { field: 'usable_quantity' },
  { field: 'minimum' },
  { field: 'target' },
  { field: 'suggested_quantity' },
  { field: 'checked_at' },
];

export const ReorderLevelViews = defineView({
  list: { label: 'All Levels', type: 'grid', data, columns, sort: [{ field: 'item_code', order: 'asc' }] },
  listViews: {
    running_low: {
      label: 'Running Low',
      type: 'grid',
      data,
      columns: columns.filter(({ field }) => field !== 'target' && field !== 'item_code'), // the suggestion says how much; without them the list fits a laptop
      filter: [{ field: 'is_low', operator: 'equals', value: true }],
      sort: [{ field: 'suggested_quantity', order: 'desc' }],
      userActions: { editInline: false },
    },
  },
});
