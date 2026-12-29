import { defineView } from '@objectstack/spec';

const data = { provider: 'object' as const, object: 'erp_conversion' };
const columns = [
  { field: 'conversion_number', link: true },
  { field: 'status' },
  { field: 'items_out' },
  { field: 'items_in' }, // the last one that a phone shows
  { field: 'conversion_date' },
  { field: 'warehouse' },
  { field: 'listed_loss' },
  { field: 'comparison' },
  { field: 'reverses' },
];
const sort = [{ field: 'conversion_number', order: 'desc' as const }];

export const ConversionViews = defineView({
  list: { label: 'All Conversions', type: 'grid', data, columns, sort },
  listViews: {
    drafts: { label: 'Drafts', type: 'grid', data, columns, sort, filter: [{ field: 'status', operator: 'equals', value: 'draft' }] },
    this_month: {
      label: 'Posted This Month', type: 'grid', data, columns, sort,
      filter: [{ field: 'status', operator: 'not_equals', value: 'draft' }, { field: 'conversion_date', operator: 'greater_than_or_equal', value: '{current_month_start}' }],
    },
  },
});
