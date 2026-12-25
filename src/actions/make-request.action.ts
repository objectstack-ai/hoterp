import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { DAYS } from '../posting/days.js';
import { LISTED, LOW_LEVELS } from '../posting/low-levels.js';
import { MISSING, NEEDS_OF_SALES_ORDER, NEEDS_OF_SALES_ORDER_REFUSALS, NEEDS_OF_WORK_ORDER } from '../posting/missing.js';
import { ORDERS } from '../posting/orders.js';
import { POSTING_REFUSALS, postingBody } from '../posting/posting.js';
import { PROJECTED } from '../posting/projected.js';
import { QUANTITIES } from '../posting/quantities.js';
import { REFUSE_ALL, refusals } from '../posting/refusals.js';
import { MAKE_REQUESTS, READING } from '../posting/requests.js';
import { SUMS_BY_PLACE } from '../posting/reserved.js';
import { ISSUING } from '../production/issuing.js';
import { ACTIVE_BILLS } from '../production/orders-to-make.js';
import { ORDER_NUMBERS } from '../production/order-numbers.js';
import { WORK_ORDER_BUTTON_REFUSALS, WORK_ORDER_BUTTONS, WORK_ORDERS } from '../production/work-orders.js';
import { WAITING_FOR_ORDERS } from '../quality/waiting-for-orders.js';
import { TICKED, TICKED_ROWS } from './ticked.js';

/** Rule 49 of docs/stages/02/design.md: draft requests for whoever presses. Whoever reads what they start from may, because everybody writes requests. */

const REQUEST_LOW = `${TICKED}
if (!ctx.user || !ticked.length) throw { code: 'DOCUMENT_NOT_FOUND' };
const today = dayOf(new Date());

return ctx.api.transaction(async () => {
  const levels = await lowLevels(ticked, today);
  const wanted = levels.filter(({ quantity }) => quantity > 0);
  const planned = levels.filter(({ planned }) => planned).map(({ place }) => place);
  const notLow = levels.filter(({ planned, quantity }) => !planned && quantity === null).map(({ place }) => place);
  const onDrafts = levels.filter(({ quantity }) => quantity !== null && quantity <= 0).map(({ place, drafts }) => ({ ...place, drafts }));
  if (!wanted.length) {
    const found = [];
    if (planned.length) found.push({ reason: 'planned', params: { items: named(planned) } });
    if (notLow.length) found.push({ reason: 'not_low', params: { items: named(notLow) } });
    if (onDrafts.length) found.push({ reason: 'drafts', params: { items: named(onDrafts), drafts: allDrafts(onDrafts) } });
    refuseAll('NOTHING_TO_REQUEST', found, {}, null);
  }
  const made = await makeRequests(wanted.map(({ item, level, quantity }) => (
    { item: item.id, warehouse: level.warehouse, quantity: fromWhole(quantity), unit: item.base_unit, base_unit: item.base_unit })));
  return {
    made: made.map(({ request, lines }) => ({ request, lines })),
    on_drafts: onDrafts.length ? onDrafts.map(({ drafts, ...place }) => ({ ...place, drafts: drafts.join(', ') })) : undefined,
    not_low: named(notLow),
    planned: named(planned),
  };
}, { require: true });
`;

/** Behind the texts of src/posting/missing.ts, for a caller with this capability. On a work order the answer names what could be made instead (rule 128 of stage 4). */
const requestMissing = (capability: string) => `
if (!ctx.user || !ctx.recordId || !ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };
if (!(ctx.user.systemPermissions ?? []).includes('${capability}')) throw { code: 'NOT_ALLOWED' };
return ctx.api.transaction(async () => {
  const { order, items, link, missing, planned } = await needsOf(ctx.recordId);
  const document = order.order_number;
  if (!missing.length && planned.length) throw { code: 'NOTHING_TO_REQUEST', reason: 'missing_planned', params: { document, items: listed(planned) } };
  if (!missing.length) throw { code: 'NOTHING_TO_REQUEST', reason: 'nothing_missing', params: { document } };
  const [{ id: request, request: number, lines: count }] = await makeRequests(missing.map(({ id, item, warehouse, quantity, on }) => {
    const { base_unit } = items.get(item);
    return { item, warehouse, quantity: fromWhole(quantity), unit: base_unit, base_unit, needed_by: on, [link]: id };
  }));
  const bills = link === 'work_order_material' ? await activeBills(missing.map(({ item }) => item)) : new Map();
  const can_be_made = [...bills.keys()].map((item) => items.get(item).code).sort();
  const outcome = [...(can_be_made.length ? ['can_be_made'] : []), ...(planned.length ? ['planned'] : [])].join('_and_');
  return { id: request, request: number, lines: count, ...(outcome ? { outcome, can_be_made: listed(can_be_made), planned: listed(planned) } : {}) };
}, { require: true });
`;
const bodyOf = (source: string) => ({ language: 'js' as const, source, capabilities: ['api.read' as const, 'api.write' as const, 'api.transaction' as const], timeoutMs: 30_000 });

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
      { path: 'not_low', label: 'Not Requested: Not Low', format: 'text' },
      { path: 'planned', label: 'Not Requested: Planned by Need. See Suggestions to Order', format: 'text' },
    ],
  },
  refreshAfter: true,
  refusals: refusals('DOCUMENT_NOT_FOUND', 'DOCUMENT_BUSY', 'NOTHING_TO_REQUEST'),
  body: bodyOf(QUANTITIES + DAYS + REFUSE_ALL + READING + SUMS_BY_PLACE + PROJECTED + LOW_LEVELS + LISTED + MAKE_REQUESTS + REQUEST_LOW),
});

const DRAFT = '{{ result.request }} is a draft with what is missing. Check it, then submit it.';
const NOT_IN_IT = 'Not in it, because they are planned by need: {{ result.planned }}. See Suggestions to Order.';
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
  outcomeMessages: { planned: `${DRAFT} ${NOT_IN_IT}` },
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_purchase_request/record/${result.id}' },
  refusals: refusals(...NEEDS_OF_SALES_ORDER_REFUSALS, 'NOT_ALLOWED', 'NOTHING_TO_REQUEST'),
  body: bodyOf(QUANTITIES + READING + SUMS_BY_PLACE + WAITING_FOR_ORDERS + MISSING + NEEDS_OF_SALES_ORDER + ACTIVE_BILLS + LISTED + MAKE_REQUESTS + requestMissing('erp_keep_sales_orders')),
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
  outcomeMessages: { can_be_made: `${DRAFT} ${CAN_BE_MADE}`, planned: `${DRAFT} ${NOT_IN_IT}`, can_be_made_and_planned: `${DRAFT} ${CAN_BE_MADE} ${NOT_IN_IT}` },
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_purchase_request/record/${result.id}' },
  refusals: refusals(...new Set([...POSTING_REFUSALS, ...WORK_ORDER_BUTTON_REFUSALS, 'NOTHING_TO_REQUEST' as const])),
  body: postingBody(ORDERS + WORK_ORDERS + ORDER_NUMBERS + WORK_ORDER_BUTTONS + ISSUING + WAITING_FOR_ORDERS + MISSING + NEEDS_OF_WORK_ORDER + ACTIVE_BILLS + LISTED + MAKE_REQUESTS + requestMissing('erp_keep_work_orders')),
});
