import { defineView } from '@objectstack/spec';

const data = { provider: 'object' as const, object: 'erp_batch' };

export const BatchViews = defineView({
  list: {
    label: 'All Batches',
    type: 'grid',
    data,
    columns: [
      { field: 'batch_number', link: true },
      { field: 'item' },
      { field: 'expires_on' },
      { field: 'blocked_since' }, // so a phone says it of a blocked batch
      { field: 'made_on' },
      { field: 'supplier_batch_number' },
    ],
    sort: [{ field: 'expires_on', order: 'asc' }],
  },
  listViews: {
    blocked: {
      label: 'Blocked Batches',
      type: 'grid',
      data,
      columns: ['batch_number', 'item', 'blocked_because', 'blocked_since', 'blocked_by', 'expires_on'].map((field) => ({ field, link: field === 'batch_number' })),
      filter: [{ field: 'blocked_since', operator: 'is_not_null' }],
      sort: [{ field: 'blocked_since', order: 'desc' }],
      userActions: { editInline: false },
    },
  },
});
