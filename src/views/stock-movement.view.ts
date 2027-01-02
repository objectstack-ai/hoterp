import { defineView } from '@objectstack/spec';
import { approvalViews } from './approval-views.js';
import { CORRECTS } from './corrections.js';

const data = { provider: 'object' as const, object: 'erp_stock_movement' };
const columns = [
  { field: 'movement_number', link: true },
  { field: 'movement_type' },
  { field: 'status' },
  { field: 'reverses' }, // which movement a reversal takes back. The last one that a phone shows
  { field: 'from_warehouse' },
  { field: 'to_warehouse' },
  { field: 'movement_date' },
  { field: 'reason' },
  { field: 'corrects' },
  { field: 'corrected_by' },
];
const sort = [{ field: 'movement_number', order: 'desc' as const }];

export const StockMovementViews = defineView({
  list: { label: 'All Movements', type: 'grid', data, columns, sort },
  listViews: {
    drafts: { label: 'Drafts', type: 'grid', data, columns, sort, filter: [{ field: 'status', operator: 'equals', value: 'draft' }] },
    corrections: { label: 'Corrections Not Posted', type: 'grid', data, columns, sort, filter: [{ field: 'status', operator: 'equals', value: 'draft' }, CORRECTS] },
    ...approvalViews(data, 'movement_number', ['movement_type'], ['from_warehouse', 'to_warehouse', 'movement_date', 'reason']),
  },
});
