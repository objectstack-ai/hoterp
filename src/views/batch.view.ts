import { defineView } from '@objectstack/spec';

export const BatchViews = defineView({
  list: {
    label: 'All Batches',
    type: 'grid',
    data: { provider: 'object', object: 'erp_batch' },
    columns: [
      { field: 'batch_number', link: true },
      { field: 'item' },
      { field: 'expires_on' },
      { field: 'made_on' },
      { field: 'supplier_batch_number' },
    ],
    sort: [{ field: 'expires_on', order: 'asc' }],
  },
});
