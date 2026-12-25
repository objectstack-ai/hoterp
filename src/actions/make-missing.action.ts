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
import { READING } from '../posting/requests.js';
import { SUMS_BY_PLACE } from '../posting/reserved.js';
import { ISSUING } from '../production/issuing.js';
import { ORDER_NUMBERS } from '../production/order-numbers.js';
import { FILL_ORDER } from '../production/orders-as-saved.js';
import { ACTIVE_BILLS, ORDERS_TO_MAKE } from '../production/orders-to-make.js';
import { WORK_ORDER_BUTTON_REFUSALS, WORK_ORDER_BUTTONS, WORK_ORDERS } from '../production/work-orders.js';
import { WAITING_FOR_ORDERS } from '../quality/waiting-for-orders.js';
import { TICKED, TICKED_ROWS } from './ticked.js';

/** Rule 128 of docs/stages/04/design.md: draft work orders for what is low, and for what an order lacks. One for each line, and only for what has an active bill. */

const mayMake = "if (!(ctx.user.systemPermissions ?? []).includes('erp_keep_work_orders')) throw { code: 'NOT_ALLOWED' };";
const MAKING = ORDER_NUMBERS + FILL_ORDER + ACTIVE_BILLS + ORDERS_TO_MAKE;

/** The levels are held, so of two who press at once the second finds the drafts of the first. */
const MAKE_LOW = `${TICKED}
if (!ctx.user || !ticked.length) throw { code: 'DOCUMENT_NOT_FOUND' };
${mayMake}
const today = dayOf(new Date());

return ctx.api.transaction(async () => {
  const levels = await lowLevels(ticked, today);
  const bills = await activeBills(levels.map(({ item }) => item.id));
  const of = (some) => some.map(({ place, drafts }) => ({ ...place, drafts }));
  const planned = of(levels.filter(({ planned }) => planned));
  const notLow = of(levels.filter(({ planned, quantity }) => !planned && quantity === null));
  const onDrafts = of(levels.filter(({ quantity }) => quantity !== null && quantity <= 0));
  const noBill = of(levels.filter(({ item, quantity }) => quantity > 0 && !bills.has(item.id)));
  const wanted = levels.filter(({ item, quantity }) => quantity > 0 && bills.has(item.id));
  if (!wanted.length) {
    const found = [];
    if (planned.length) found.push({ reason: 'planned', params: { items: named(planned) } });
    if (notLow.length) found.push({ reason: 'not_low', params: { items: named(notLow) } });
    if (onDrafts.length) found.push({ reason: 'drafts', params: { items: named(onDrafts), drafts: allDrafts(onDrafts) } });
    if (noBill.length) found.push({ reason: 'no_bill', params: { items: named(noBill) } });
    refuseAll('NOTHING_TO_MAKE', found, {}, null);
  }
  const made = await makeWorkOrders(wanted.map(({ item, level, quantity }) => ({ item, warehouse: level.warehouse, quantity })), bills);
  return {
    made: made.map(({ order, item, quantity }) => ({ order, item, quantity })),
    on_drafts: onDrafts.length ? onDrafts.map(({ drafts, ...place }) => ({ ...place, drafts: drafts.join(', ') })) : undefined,
    no_bill: named(noBill),
    not_low: named(notLow),
    planned: named(planned),
  };
}, { require: true });
`;

/** Behind the texts of src/posting/missing.ts: the order is held, as there. */
const MAKE_MISSING = `
if (!ctx.user || !ctx.recordId || !ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };
${mayMake}
return ctx.api.transaction(async () => {
  const { order, items, link, missing, covered, planned } = await needsOf(ctx.recordId);
  const document = order.order_number;
  const bills = await activeBills(missing.map(({ item }) => item));
  const bought = missing.filter(({ item }) => !bills.has(item)).map(({ item, quantity }) => items.get(item).code + ' ' + fromWhole(quantity));
  const wanted = missing.filter(({ item }) => bills.has(item));
  if (!wanted.length) {
    const found = [];
    if (covered.length) found.push({ reason: 'covered', params: { document, drafts: listed(covered) } });
    if (bought.length) found.push({ reason: 'bought', params: { document, items: listed(bought) } });
    if (planned.length) found.push({ reason: 'planned', params: { items: listed(planned) } });
    refuseAll('NOTHING_TO_MAKE', found.length ? found : [{ reason: 'nothing_missing', params: { document } }]);
  }
  const made = await makeWorkOrders(wanted.map(({ id, item, warehouse, quantity, on }) => ({ item: items.get(item), warehouse, quantity, more: { due_on: on, [link]: id } })), bills);
  return {
    made: made.map(({ order, item, quantity }) => ({ order, item, quantity })),
    drafts: covered.length ? listed(covered) : undefined,
    bought: bought.length ? listed(bought) : undefined,
    planned: planned.length ? listed(planned) : undefined,
  };
}, { require: true });
`;

const made = {
  path: 'made', format: 'table' as const,
  columns: [{ path: 'order', label: 'Work Order' }, { path: 'item', label: 'Item' }, { path: 'quantity', label: 'Quantity' }],
};
const ai = (description: string) => ({ exposed: true, requiresConfirmation: true, description });

/** Runs once for all ticked levels: the views of the reorder levels name it (`bulkActionDefs`). */
export const MakeLowStock = defineAction({
  name: 'erp_make_low_stock',
  label: 'Make',
  objectName: 'erp_reorder_level',
  icon: 'factory',
  type: 'script',
  ...TICKED_ROWS,
  requiredPermissions: ['erp_keep_work_orders'],
  description: 'Makes a draft work order for each item that is low now and has an active bill of materials. What drafts already ask for is not made again.',
  // As *Order*: order-low-stock.action.ts.
  resultDialog: {
    title: 'Draft Work Orders',
    description: 'Check them under Work Orders, then release them.',
    acknowledge: 'Close',
    fields: [
      made,
      {
        path: 'on_drafts',
        label: 'Not Made Again: Drafts Already Ask for It',
        format: 'table',
        columns: [{ path: 'item', label: 'Item' }, { path: 'warehouse', label: 'Warehouse' }, { path: 'drafts', label: 'Drafts' }],
      },
      { path: 'no_bill', label: 'Not Made: No Active Bill of Materials', format: 'text' },
      { path: 'not_low', label: 'Not Made: Not Low', format: 'text' },
      { path: 'planned', label: 'Not Made: Planned by Need. See Suggestions to Make', format: 'text' },
    ],
  },
  refreshAfter: true,
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'DOCUMENT_BUSY', 'NOTHING_TO_MAKE'),
  body: {
    language: 'js',
    source: QUANTITIES + DAYS + REFUSE_ALL + READING + SUMS_BY_PLACE + PROJECTED + LOW_LEVELS + LISTED + MAKING + MAKE_LOW,
    capabilities: ['api.read', 'api.write', 'api.transaction'],
    timeoutMs: 30_000,
  },
});

const missing = {
  label: 'Make What Is Missing',
  icon: 'factory',
  type: 'script' as const,
  locations: ['record' as const],
  requiredPermissions: ['erp_keep_work_orders'],
  resultDialog: {
    title: 'Draft Work Orders',
    description: 'Each one names the line it is for, and what it makes is reserved for that line. Check them under Work Orders, then release them.',
    acknowledge: 'Close',
    fields: [
      made,
      { path: 'drafts', label: 'Not Made Again: These Drafts Already Cover the Rest', format: 'text' as const },
      { path: 'bought', label: 'Missing Too, but Without an Active Bill of Materials', format: 'text' as const },
      { path: 'planned', label: 'Not Made: Planned by Need. See Suggestions to Make', format: 'text' as const },
    ],
  },
  refreshAfter: true,
};

export const MakeMissing = defineAction({
  ...missing,
  name: 'erp_make_missing',
  objectName: 'erp_sales_order',
  order: 10,
  visible: P`record.status == 'confirmed' || (record.status == 'draft' && record.first_confirmed_at != null)`,
  description: 'Makes a draft work order for each line that lacks something and has an active bill of materials.',
  ai: ai(
    'Makes draft work orders for what a confirmed sales order lacks: one for each line whose item has an active bill of materials, for what neither stock, purchasing nor production covers yet. Nothing is made until a draft is released. The answer names the drafts it `made`, the `drafts` that already cover other lines, what has to be `bought`, and in `planned` the items that are planned by need, which are left to the plan.',
  ),
  refusals: refusals(...NEEDS_OF_SALES_ORDER_REFUSALS, 'NOT_ALLOWED', 'NOTHING_TO_MAKE'),
  body: {
    language: 'js',
    source: QUANTITIES + REFUSE_ALL + READING + SUMS_BY_PLACE + WAITING_FOR_ORDERS + MISSING + NEEDS_OF_SALES_ORDER + MAKING + LISTED + MAKE_MISSING,
    capabilities: ['api.read', 'api.write', 'api.transaction'],
    timeoutMs: 30_000,
  },
});

/** One level down each time it is pressed: the drafts it makes have materials of their own. */
export const MakeMissingMaterials = defineAction({
  ...missing,
  name: 'erp_make_missing_materials',
  objectName: 'erp_work_order',
  order: 9,
  visible: P`record.status == 'released' || (record.status == 'draft' && record.first_released_at != null)`,
  description: 'Makes a draft work order for each material that is missing and has an active bill of materials.',
  ai: ai(
    'Makes draft work orders for the materials that a released work order lacks: one for each material that has an active bill of materials, for what neither stock, purchasing nor production covers yet. Nothing is made until a draft is released. The answer names the drafts it `made`, the `drafts` that already cover other materials, what has to be `bought`, and in `planned` the items that are planned by need, which are left to the plan.',
  ),
  refusals: refusals(...new Set([...POSTING_REFUSALS, ...WORK_ORDER_BUTTON_REFUSALS, 'NOTHING_TO_MAKE' as const])),
  body: postingBody(ORDERS + WORK_ORDERS + ORDER_NUMBERS + WORK_ORDER_BUTTONS + ISSUING + WAITING_FOR_ORDERS + MISSING + NEEDS_OF_WORK_ORDER + FILL_ORDER + ACTIVE_BILLS + ORDERS_TO_MAKE + LISTED + MAKE_MISSING),
});
