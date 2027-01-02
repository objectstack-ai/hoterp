import { defineView } from '@objectstack/spec';
import { approvalViews } from './approval-views.js';

const data = { provider: 'object' as const, object: 'erp_purchase_request' };
const columns = [{ field: 'request_number', link: true }, { field: 'status' }, { field: 'owner_id' }, { field: 'note' }, { field: 'created_at' }];
const sort = [{ field: 'request_number', order: 'desc' as const }];

/** Whoever is not in Purchasing finds their own here, whichever view they open: the object is private. */
export const PurchaseRequestViews = defineView({
  list: { label: 'All Purchase Requests', type: 'grid', data, columns, sort },
  listViews: {
    submitted: { label: 'Submitted', type: 'grid', data, columns, sort, filter: [{ field: 'status', operator: 'equals', value: 'submitted' }] },
    mine: { label: 'My Requests', type: 'grid', data, columns, sort, filter: [{ field: 'owner_id', operator: 'equals', value: '{current_user_id}' }] },
    ...approvalViews(data, 'request_number', ['owner_id'], ['status', 'note']),
  },
});
