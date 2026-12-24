import { defineView } from '@objectstack/spec';

const data = { provider: 'object' as const, object: 'erp_stock_movement' };
const columns = [
  { field: 'movement_number', link: true },
  { field: 'movement_type' },
  { field: 'from_warehouse' },
  { field: 'to_warehouse' },
  { field: 'status' },
  // Without it a reversal looks like any other movement. A screen of 1280 shows the columns up to this one in full.
  { field: 'reverses' },
  { field: 'movement_date' },
  { field: 'reason' },
];
const sort = [{ field: 'movement_number', order: 'desc' as const }];

export const StockMovementViews = defineView({
  list: { label: 'All Movements', type: 'grid', data, columns, sort },
  listViews: {
    drafts: { label: 'Drafts', type: 'grid', data, columns, sort, filter: [{ field: 'status', operator: 'equals', value: 'draft' }] },
  },
});
