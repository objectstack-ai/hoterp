import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { requestLowStock } from '../logic/requests/request-low-stock.js';
import { requestMissingOfSalesOrder, requestMissingOfWorkOrder } from '../logic/requests/request-missing.js';
import { NEEDS_OF_SALES_ORDER_REFUSALS } from '../posting/missing.js';
import { POSTING_REFUSALS } from '../posting/posting.js';
import { refusals } from '../posting/refusals.js';
import { WORK_ORDER_BUTTON_REFUSALS } from '../production/work-orders.js';
import { TICKED_ROWS } from './ticked.js';

/** Runs once for all ticked levels: the views of the reorder levels name it (`bulkActionDefs`). */
export const RequestLowStock = defineAction({
  name: 'erp_request_low_stock',
  label: 'Request',
  objectName: 'erp_reorder_level',
  icon: 'hand-helping',
  type: 'script',
  ...TICKED_ROWS,
  description: 'Makes a draft purchase request of what is low now. What drafts already ask for is not requested again.',
  // As *Order*: order-low-stock.action.ts.
  resultDialog: {
    title: 'Draft Purchase Requests',
    description: 'Check them under Purchase Requests, then submit them.',
    acknowledge: 'Close',
    fields: [
      { path: 'made', format: 'table', columns: [{ path: 'request', label: 'Request' }, { path: 'lines', label: 'Lines' }] },
      {
        path: 'on_drafts',
        label: 'Not Requested Again: Drafts Already Ask for It',
        format: 'table',
        columns: [{ path: 'item', label: 'Item' }, { path: 'warehouse', label: 'Warehouse' }, { path: 'drafts', label: 'Drafts' }],
      },
      {
        path: 'partly',
        label: 'Only the Rest Requested: Drafts Already Ask for a Part',
        format: 'table',
        columns: [{ path: 'item', label: 'Item' }, { path: 'warehouse', label: 'Warehouse' }, { path: 'drafts', label: 'Drafts' }],
      },
      { path: 'not_low', label: 'Not Requested: Not Low', format: 'text' },
      { path: 'planned', label: 'Not Requested: Planned by Need. See Suggestions, view To Order', format: 'text' },
    ],
  },
  refreshAfter: true,
  refusals: refusals('DOCUMENT_NOT_FOUND', 'DOCUMENT_BUSY', 'NOTHING_TO_REQUEST'),
  handler: requestLowStock,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});

/** The answer of Request What Is Missing says up to four things after its first sentence, and each combination of them is an outcome of its own. */
const SAID_TOO = ['can_be_made', 'planned', 'drafts', 'partly'] as const;
export const requestOutcomes = (first: string, sentences: Partial<Record<(typeof SAID_TOO)[number], string>>, space = ' ') => {
  const may = SAID_TOO.filter((what) => sentences[what]);
  return Object.fromEntries(
    Array.from({ length: 2 ** may.length - 1 }, (_, i) => i + 1).map((set) => {
      const said = may.filter((_, i) => set & (1 << i));
      return [said.join('_and_'), [first, ...said.map((what) => sentences[what])].join(space)];
    }),
  );
};

const DRAFT = '{{ result.request }} is a draft with what is missing. Check it, then submit it.';
const NOT_IN_IT = 'Not in it, because they are planned by need: {{ result.planned }}. See Suggestions, view To Order.';
const DRAFTS = 'What these drafts already cover is not in it: {{ result.drafts }}.';
const PARTLY = 'It is for the rest only, because these drafts already ask for a part: {{ result.partly }}.';
const CAN_BE_MADE =
  'You can make some of it yourself, because it has a bill of materials: {{ result.can_be_made }}. Then take it off the request and press Make What Is Missing.';

export const RequestMissing = defineAction({
  name: 'erp_request_missing',
  label: 'Request What Is Missing',
  objectName: 'erp_sales_order',
  icon: 'hand-helping',
  type: 'script',
  order: 9, // after what changes the order itself, which stays on the page and not in its menu
  locations: ['record'],
  visible: P`record.status == 'confirmed' || (record.status == 'draft' && record.first_confirmed_at != null)`,
  requiredPermissions: ['erp_keep_sales_orders'],
  description: 'Makes a draft purchase request of what this order needs and neither stock, purchasing nor production covers yet.',
  successMessage: DRAFT,
  outcomeMessages: requestOutcomes(DRAFT, { planned: NOT_IN_IT, drafts: DRAFTS, partly: PARTLY }),
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_purchase_request/record/${result.id}' },
  refusals: refusals(...NEEDS_OF_SALES_ORDER_REFUSALS, 'NOT_ALLOWED', 'NOTHING_TO_REQUEST'),
  handler: requestMissingOfSalesOrder,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});

/** Rule 128 of docs/stages/04/design.md: all that is missing, also what has a bill. Whoever wants to make that presses *Make What Is Missing* first. */
export const RequestMissingMaterials = defineAction({
  name: 'erp_request_missing_materials',
  label: 'Request What Is Missing',
  objectName: 'erp_work_order',
  icon: 'hand-helping',
  type: 'script',
  order: 10,
  locations: ['record'],
  visible: P`record.status == 'released' || (record.status == 'draft' && record.first_released_at != null)`,
  requiredPermissions: ['erp_keep_work_orders'],
  description: 'Makes a draft purchase request of the materials this order still needs and neither stock, purchasing nor production covers yet.',
  successMessage: DRAFT,
  outcomeMessages: requestOutcomes(DRAFT, { can_be_made: CAN_BE_MADE, planned: NOT_IN_IT, drafts: DRAFTS, partly: PARTLY }),
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_purchase_request/record/${result.id}' },
  refusals: refusals(...new Set([...POSTING_REFUSALS, ...WORK_ORDER_BUTTON_REFUSALS, 'NOTHING_TO_REQUEST' as const])),
  handler: requestMissingOfWorkOrder,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
