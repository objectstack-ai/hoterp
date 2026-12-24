import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';
import { TICKED_ROWS } from './ticked.js';

/** Rule 49: draft requests for whoever presses. Whoever reads what they start from may, because everybody writes requests. */

/** Runs once for all ticked levels: the views of the reorder levels name it (`bulkActionDefs`). */
export const RequestLowStock = defineAction({
  name: 'erp_request_low_stock',
  label: 'Request',
  objectName: 'erp_reorder_level',
  icon: 'hand-helping',
  type: 'script',
  ...TICKED_ROWS,
  description: 'Makes a draft purchase request of what is low now. What drafts already ask for is not requested again.',
  refreshAfter: true,
  ...notBuiltYet([], 'ticked lines'),
});

export const RequestMissing = defineAction({
  name: 'erp_request_missing',
  label: 'Request What Is Missing',
  objectName: 'erp_sales_order',
  icon: 'hand-helping',
  type: 'script',
  order: 4,
  locations: ['record'],
  visible: P`record.status == 'confirmed' || (record.status == 'draft' && record.first_confirmed_at != null)`,
  description: 'Makes a draft purchase request of what this order needs and neither stock nor purchasing covers yet.',
  refreshAfter: true,
  ...notBuiltYet([]),
});
