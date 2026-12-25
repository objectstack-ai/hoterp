import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { DAYS } from '../posting/days.js';
import { LISTED, LOW_LEVELS } from '../posting/low-levels.js';
import { PROJECTED } from '../posting/projected.js';
import { QUANTITIES } from '../posting/quantities.js';
import { REFUSE_ALL, refusals } from '../posting/refusals.js';
import { MAKE_REQUESTS, READING } from '../posting/requests.js';
import { SUMS_BY_PLACE } from '../posting/reserved.js';
import { WAITING_FOR_ORDERS } from '../quality/waiting-for-orders.js';
import { TICKED, TICKED_ROWS } from './ticked.js';

/** Rule 49: draft requests for whoever presses. Whoever reads what they start from may, because everybody writes requests. */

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

/**
 * What each line of this order needs: open, less what is reserved for it, less its part of what is free, less what is on its way for it.
 *
 * The order is held. So its lines stay as they are read, and of two who press the second finds the draft of the first. Receipts for its lines wait too.
 * What is on its way is read before the stock, as in src/posting/projected.ts.
 *
 * What came for a line and waits for inspection is on its way too (rule 218 of docs/stages/06-quality/design.md).
 *
 * What is free goes first to draft deliveries of other lines, as far as these have it not reserved, and to the lines before (rule 36).
 */
const REQUEST_MISSING = `
if (!ctx.user || !ctx.recordId || !ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };
if (!(ctx.user.systemPermissions ?? []).includes('erp_keep_sales_orders')) throw { code: 'NOT_ALLOWED' };
const id = ctx.recordId;
const Order = ctx.api.object('erp_sales_order');
const takeOrder = async () => {
  for (let tries = 1; ; tries++) {
    const order = await Order.findOne({ where: { id } });
    if (!order) throw { code: 'DOCUMENT_NOT_FOUND' };
    const { status, order_number: document } = order;
    if (status === 'closed') throw { code: 'ORDER_IS_CLOSED', params: { document } };
    if (status === 'cancelled') throw { code: 'ORDER_IS_CANCELLED', params: { document } };
    if (status === 'draft' && !order.first_confirmed_at) throw { code: 'ORDER_IS_DRAFT', params: { document } };
    if ((await Order.update({ status }, { multi: true, where: { id, status } })) === 1) return Order.findOne({ where: { id } });
    if (tries === 100) throw { code: 'DOCUMENT_BUSY', params: { document } };
  }
};
/** Every row, in pages. */
const allOf = async (object, where, fields) => {
  const found = [];
  for (let page; !page || page.length === 1000; found.push(...page))
    page = await ctx.api.object(object).find({
      where: { ...where, ...(page ? { id: { $gt: page[page.length - 1].id } } : {}) }, fields: ['id', ...fields], orderBy: [{ field: 'id', order: 'asc' }], limit: 1000,
    });
  return found;
};

return ctx.api.transaction(async () => {
  const order = await takeOrder();
  const document = order.order_number;
  const rows = await ctx.api.object('erp_sales_order_line').find({ where: { sales_order: id, open_quantity: { $gt: 0 } }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 1000 });
  const items = await byId('erp_item', rows.map((line) => line.item));
  const units = await unitsOf([...items.keys()]);
  const goods = rows.filter((line) => line.warehouse && items.get(line.item).kind !== 'service');
  // Rule 251 of docs/stages/05/design.md: the plan asks for these, and would not know of a request made here.
  const lines = goods.filter((line) => items.get(line.item).planned_by !== 'need');
  const planned = [...new Set(goods.filter((line) => !lines.includes(line)).map((line) => items.get(line.item).code))].sort(compare);
  const add = (sums, key, quantity) => sums.set(key, (sums.get(key) || 0) + quantity);
  const drafted = (line) => {
    const item = items.get(line.item);
    const { base_quantity } = item ? baseQuantity(line, item, units.get(line.item + '|' + line.unit)) : {};
    return base_quantity ? whole(base_quantity) : 0;
  };

  const coming = new Map();
  for (const some of inChunks(lines.map((line) => line.id), 100)) {
    const named = { sales_order_line: { $in: some } };
    const fields = ['sales_order_line', 'line_number', 'item', 'quantity', 'unit', 'open_quantity'];
    for (const line of await allOf('erp_purchase_request_line', { ...named, purchase_request: { status: 'draft' } }, fields)) add(coming, line.sales_order_line, drafted(line));
    for (const line of await allOf('erp_purchase_request_line', { ...named, open_quantity: { $gt: 0 } }, fields)) add(coming, line.sales_order_line, whole(line.open_quantity));
    // What a line for a request line asks for is open there until it is confirmed.
    for (const line of await allOf('erp_purchase_order_line', { ...named, purchase_order: { status: 'draft' }, confirmed: { $ne: true }, purchase_request_line: null }, fields))
      add(coming, line.sales_order_line, drafted(line));
    for (const line of await allOf('erp_purchase_order_line', { ...named, open_quantity: { $gt: 0 } }, fields)) add(coming, line.sales_order_line, whole(line.open_quantity));
  }

  const today = String(order.today).slice(0, 10);
  for (const [line, quantity] of await waitingFor('sales_order_line', lines.map((line) => line.id), today)) add(coming, line, quantity);

  const usable = await usableIn(lines, today);
  const reserved = await reservedIn(lines);
  /** By place and order line, what draft deliveries hold. */
  const held = new Map();
  const wanted = new Set(lines.map(placeOf));
  const deliveries = new Map(
    (await allOf('erp_delivery', { status: 'draft', kind: 'delivery', warehouse: { $in: [...new Set(lines.map((line) => line.warehouse))] } }, ['warehouse'])).map((row) => [row.id, row.warehouse]),
  );
  for (const some of inChunks([...deliveries.keys()], 200))
    for (const line of await allOf('erp_delivery_line', { delivery: { $in: some }, item: { $in: [...items.keys()] } }, ['delivery', 'order_line', 'line_number', 'item', 'quantity', 'unit'])) {
      const place = placeOf({ item: line.item, warehouse: deliveries.get(line.delivery) });
      if (!wanted.has(place) || !line.order_line) continue;
      if (!held.has(place)) held.set(place, new Map());
      add(held.get(place), line.order_line, drafted(line));
    }
  const holders = await byId('erp_sales_order_line', [...held.values()].flatMap((byLine) => [...byLine.keys()]));
  /** By place and order line, what is gone from what is free there. */
  const gone = new Map();
  for (const [place, byLine] of held) {
    const beyond = new Map();
    for (const [order_line, quantity] of byLine) {
      const holder = holders.get(order_line);
      beyond.set(order_line, Math.max(0, quantity - (holder && placeOf(holder) === place ? whole(holder.reserved_quantity || 0) : 0)));
    }
    gone.set(place, beyond);
  }

  const missing = [];
  for (const line of lines) {
    const place = placeOf(line);
    if (!gone.has(place)) gone.set(place, new Map());
    const others = [...gone.get(place)].reduce((sum, [holder, quantity]) => sum + (holder === line.id ? 0 : quantity), 0);
    const free = Math.max(0, Math.max(0, (usable.get(place) || 0) - (reserved.get(place) || 0)) - others);
    const waiting = whole(line.open_quantity) - whole(line.reserved_quantity || 0);
    const takes = Math.min(waiting, free);
    gone.get(place).set(line.id, Math.max(gone.get(place).get(line.id) || 0, takes));
    const quantity = waiting - takes - (coming.get(line.id) || 0);
    const { base_unit } = items.get(line.item);
    if (quantity > 0)
      missing.push({ item: line.item, warehouse: line.warehouse, quantity: fromWhole(quantity), unit: base_unit, base_unit, needed_by: line.promised_on || null, sales_order_line: line.id });
  }
  if (!missing.length && planned.length) throw { code: 'NOTHING_TO_REQUEST', reason: 'missing_planned', params: { document, items: listed(planned) } };
  if (!missing.length) throw { code: 'NOTHING_TO_REQUEST', reason: 'nothing_missing', params: { document } };
  const [{ id: request, request: number, lines: count }] = await makeRequests(missing);
  return { id: request, request: number, lines: count, ...(planned.length ? { outcome: 'planned', planned: listed(planned) } : {}) };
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
  description: 'Makes a draft purchase request of what this order needs and neither stock nor purchasing covers yet.',
  successMessage: '{{ result.request }} is a draft with what is missing. Check it, then submit it.',
  outcomeMessages: {
    planned: '{{ result.request }} is a draft with what is missing. Check it, then submit it. Not in it, because they are planned by need: {{ result.planned }}. See Suggestions to Order.',
  },
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_purchase_request/record/${result.id}' },
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'DOCUMENT_BUSY', 'ORDER_IS_DRAFT', 'ORDER_IS_CLOSED', 'ORDER_IS_CANCELLED', 'NOTHING_TO_REQUEST'),
  body: bodyOf(QUANTITIES + READING + SUMS_BY_PLACE + WAITING_FOR_ORDERS + LISTED + MAKE_REQUESTS + REQUEST_MISSING),
});
