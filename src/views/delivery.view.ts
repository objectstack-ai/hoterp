import { defineView } from '@objectstack/spec';
import { CORRECTS } from './corrections.js';

const data = { provider: 'object' as const, object: 'erp_delivery' };
const columns = [
  { field: 'delivery_number', link: true },
  { field: 'customer' },
  { field: 'kind' },
  { field: 'status' },
  { field: 'delivery_date' },
  { field: 'warehouse' },
  { field: 'reverses' },
  { field: 'corrects' },
  { field: 'corrected_by' },
];
const sort = [{ field: 'delivery_number', order: 'desc' as const }];

export const DeliveryViews = defineView({
  list: { label: 'All Deliveries', type: 'grid', data, columns, sort },
  listViews: {
    drafts: { label: 'Drafts', type: 'grid', data, columns, sort, filter: [{ field: 'status', operator: 'equals', value: 'draft' }] },
    corrections: { label: 'Corrections Not Posted', type: 'grid', data, columns, sort, filter: [{ field: 'status', operator: 'equals', value: 'draft' }, CORRECTS] },
  },
});
