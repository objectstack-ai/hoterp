import { defineView } from '@objectstack/spec';

const data = { provider: 'object' as const, object: 'erp_hold' };
/** On a phone: which goods, how many are left, what is wrong and where they are. */
const columns = [
  { field: 'hold_number', link: true },
  { field: 'item' },
  { field: 'left_quantity' },
  { field: 'what_is_wrong' },
  { field: 'where_they_stand' },
  { field: 'pictures' },
  { field: 'reason' },
  { field: 'warehouse' },
  // Of pieces in the workshop, which are in no warehouse yet.
  { field: 'work_order' },
  { field: 'operation' },
  { field: 'batch' },
  { field: 'supplier' },
  { field: 'responsible' },
  { field: 'quantity' },
  { field: 'unit' }, // export writes the number alone, and only the columns that are shown
];
const filters = (...fields: string[]) => ({ element: 'dropdown' as const, fields: fields.map((field) => ({ field })) });

export const HoldViews = defineView({
  list: {
    label: 'All Held Goods',
    type: 'grid',
    data,
    columns: [...columns.slice(0, 3), { field: 'status' }, ...columns.slice(3)],
    userFilters: filters('status', 'reason', 'item', 'warehouse', 'supplier'),
    sort: [{ field: 'hold_number', order: 'desc' }],
    userActions: { editInline: false },
  },
  listViews: {
    open: {
      label: 'Not Decided',
      type: 'grid',
      data,
      columns,
      filter: [{ field: 'status', operator: 'equals', value: 'open' }],
      userFilters: filters('reason', 'item', 'warehouse', 'supplier'),
      sort: [{ field: 'hold_number', order: 'asc' }], // oldest first
      userActions: { editInline: false },
    },
  },
});
