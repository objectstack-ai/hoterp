import { QUANTITIES } from './quantities.js';
import type { RefusalCode } from './refusals.js';

/**
 * Source texts about purchase requests, because a body cannot import: rules 46, 47 and 49 of docs/stages/02/design.md. ⛔ Never copy them by hand.
 */

/** A request is submitted, withdrawn, changed and deleted by nobody but its writer. For a button of the request itself, after `ctx.record` was checked. */
export const WRITER_ONLY = "if (ctx.record.owner_id !== ctx.user.id) throw { code: 'NOT_YOUR_REQUEST', params: { document: ctx.record.request_number } };";

/** For a body that has not the posting routine in front, which brings its own: `inChunks` and `byId`. And `unitsOf(items)`, and
 * `compare` by UTF-16 code unit, never by the collation of the database. */
export const READING = `
const inChunks = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
const byId = async (object, ids) => {
  const found = new Map();
  for (const some of inChunks([...new Set(ids.filter(Boolean))], 500))
    for (const record of await ctx.api.object(object).find({ where: { id: { $in: some } }, limit: 500 })) found.set(record.id, record);
  return found;
};
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
/** By item and unit: 'item|unit'. */
const unitsOf = async (items) => {
  const units = new Map();
  for (const some of inChunks([...new Set(items)], 100))
    for (const unit of await ctx.api.object('erp_item_unit').find({ where: { item: { $in: some } }, limit: 5000 })) units.set(unit.item + '|' + unit.unit, unit);
  return units;
};
`;

/**
 * What orders and requests share. It goes behind `QUANTITIES` and needs `inChunks` and `byId`.
 *
 * - `takeRequestLines(ids)`: step 2 of the *Order of writes*. Holds the requests of these lines until the transaction ends, by a write that changes
 *   nothing, sorted by id. Answers the lines and their requests as they are then. Purchase orders are taken before, sales orders after.
 * - `requestedBy(purchase_order)`: the same for the request lines that the lines of an order name.
 * - `writeRequested(taken, saved)`: step 5, after the order lines. *Ordered* and *open* of these lines, from all purchase order lines that name them.
 *   `saved` is a line of a draft order that its hook has not written yet, as it will be: with the link it will have, or none.
 * - `orderNaming(where)`: the number of a purchase order that is not cancelled and names one of the request lines, or undefined.
 */
export const REQUESTED = `
const takeRequestLines = async (ids) => {
  const requests = new Map();
  const Request = ctx.api.object('erp_purchase_request');
  const named = await byId('erp_purchase_request_line', ids);
  for (const id of [...new Set([...named.values()].map((line) => line.purchase_request))].sort()) {
    for (let tries = 1; ; tries++) {
      const request = await Request.findOne({ where: { id } });
      if (!request) break; // deleted meanwhile, and its lines with it
      const { status } = request;
      if ((await Request.update({ status }, { multi: true, where: { id, status } })) === 1) {
        // Read again: another action may have changed it, and not its status, while this one waited.
        requests.set(id, await Request.findOne({ where: { id } }));
        break;
      }
      if (tries === 100) throw { code: 'DOCUMENT_BUSY', params: { document: request.request_number } };
    }
  }
  return { lines: requests.size ? await byId('erp_purchase_request_line', ids) : new Map(), requests };
};
const requestedBy = async (purchase_order) => {
  const naming = await ctx.api.object('erp_purchase_order_line').find({
    where: { purchase_order, purchase_request_line: { $ne: null } }, fields: ['id', 'purchase_request_line'], limit: 1000,
  });
  return takeRequestLines(naming.map((line) => line.purchase_request_line));
};
const writeRequested = async ({ lines, requests }, saved) => {
  if (!lines.size) return;
  const naming = [];
  for (const some of inChunks([...lines.keys()], 100))
    for (let page; !page || page.length === 1000; naming.push(...page))
      page = await ctx.api.object('erp_purchase_order_line').find({
        where: { purchase_request_line: { $in: some }, ...(page ? { id: { $gt: page[page.length - 1].id } } : {}) },
        orderBy: [{ field: 'id', order: 'asc' }], limit: 1000,
        fields: ['id', 'purchase_order', 'purchase_request_line', 'ordered_quantity', 'delivered_quantity', 'returned_quantity'],
      });
  const orders = await byId('erp_purchase_order', naming.map((line) => line.purchase_order));
  const sums = new Map();
  const count = ({ purchase_request_line: id, ordered_quantity, delivered_quantity, returned_quantity }, status) => {
    const ordered = status === 'cancelled' ? 0 : status === 'closed' ? whole(delivered_quantity) - whole(returned_quantity) : whole(ordered_quantity || 0);
    sums.set(id, (sums.get(id) || 0) + ordered);
  };
  for (const line of naming) if (!saved || line.id !== saved.id) count(line, orders.get(line.purchase_order).status);
  if (saved && saved.purchase_request_line) count(saved, 'draft');
  for (const id of [...lines.keys()].sort()) {
    const line = lines.get(id);
    if (line.base_quantity == null) continue; // a line without an item, and nobody orders it
    const ordered = sums.get(id) || 0;
    const open = requests.get(line.purchase_request).status === 'submitted' ? Math.max(0, whole(line.base_quantity) - ordered) : 0;
    if (line.ordered_quantity == null || whole(line.ordered_quantity) !== ordered || line.open_quantity == null || whole(line.open_quantity) !== open)
      await ctx.api.object('erp_purchase_request_line').update({ id, ordered_quantity: fromWhole(ordered), open_quantity: fromWhole(open) });
  }
};
const orderNaming = async (request_line) => {
  const where = { purchase_request_line: request_line, purchase_order: { status: { $ne: 'cancelled' } } };
  const naming = await ctx.api.object('erp_purchase_order_line').findOne({ where });
  return naming && (await ctx.api.object('erp_purchase_order').findOne({ where: { id: naming.purchase_order } })).order_number;
};
`;

/**
 * For Post and Reverse of a receipt or its return, with the lines of purchase orders by id and their orders, which are taken: `writeRequested` gets the
 * answer. Rule 46: of a closed order, what was received and has not gone back counts as ordered. On a live order these change nothing of it.
 */
export const REQUESTED_OF_CLOSED = `${REQUESTED}
const requestedOfClosed = (named, orders) =>
  takeRequestLines([...named.values()].filter((line) => orders.get(line.purchase_order).status === 'closed').map((line) => line.purchase_request_line));
`;

/** Behind it, for Confirm and for the hook of the line. `refuseRequest(params, request)`: only a submitted request is ordered from. `params` has the `line`. */
export const REFUSE_REQUEST = `
const refuseRequest = (params, { request_number: request, status }) => {
  if (status !== 'submitted') throw { code: 'REQUEST_NOT_OPEN', reason: status, params: { ...params, request } };
};
`;

/** After `keptOnLine`, in the hook of a purchase order line: a line that a person saves for another request line, or for none, or deletes. */
export const REQUEST_OF_LINE = `
      const [wasFor, isFor] = [before?.purchase_request_line || null, (ctx.event !== 'beforeDelete' && line.purchase_request_line) || null];
      if (byPerson && wasFor !== isFor) {
        const taken = await takeRequestLines([wasFor, isFor]);
        const asked = taken.lines.get(isFor);
        if (asked) refuseRequest({ line: String(line.line_number) }, taken.requests.get(asked.purchase_request));
        await writeRequested(taken, { ...line, id: before?.id, purchase_request_line: isFor });
      }
`;

/**
 * For the buttons of a request and of its lines: `requestButtonBody` puts it behind the texts above.
 *
 * - `move(id, from, to, values)`: step 1. Changes the status, or refuses with the one it has. With the same status twice it holds the request.
 * - `workOut(lines, refuseUnit)`: what Submit asks of a line, and *Set Item*. Answers for each line what is kept on it: rule 46. Of a line that is
 *   `settled`, whose item stays, that is what it has.
 */
const REQUEST_BUTTONS = `
const Request = ctx.api.object('erp_purchase_request');
const Line = ctx.api.object('erp_purchase_request_line');
const move = async (id, from, to, values = {}) => {
  const moved = (await Request.update({ status: to, ...values }, { multi: true, where: { id, status: from } })) === 1;
  const request = await Request.findOne({ where: { id } });
  if (!request) throw { code: 'DOCUMENT_NOT_FOUND' };
  if (moved) return request;
  const code = { draft: 'REQUEST_IS_DRAFT', submitted: 'REQUEST_IS_SUBMITTED', rejected: 'REQUEST_IS_REJECTED', closed: 'REQUEST_IS_CLOSED' }[request.status];
  throw { code, params: { document: request.request_number } };
};
const workOut = async (lines, refuseUnit) => {
  const items = await byId('erp_item', lines.map((line) => line.item));
  const warehouses = await byId('erp_warehouse', lines.map((line) => line.warehouse));
  const named = new Map([
    ...(await byId('erp_sales_order_line', lines.map((line) => line.sales_order_line))), ...(await byId('erp_work_order_material', lines.map((line) => line.work_order_material))),
  ]);
  const units = await unitsOf([...items.keys()]);
  const worked = [];
  for (const line of lines) {
    const item = items.get(line.item);
    const warehouse = warehouses.get(line.warehouse);
    const params = { line: String(line.line_number), item: item ? item.code : '' };
    // Not only a person's own screen sends an id: it may name nothing, or something else.
    if ((line.item && !item) || (line.warehouse && !warehouse)) throw { code: 'DOCUMENT_NOT_FOUND' };
    if (warehouse && warehouse.active === false) throw { code: 'REQUESTED_WAREHOUSE_INACTIVE', params: { line: params.line, warehouse: warehouse.code } };
    if (!item) {
      if (!(whole(line.quantity) > 0)) throw { code: 'REQUESTED_NOTHING', params: { line: params.line } };
      continue;
    }
    if (item.active === false) throw { code: 'ORDERED_ITEM_INACTIVE', params };
    if (item.kind === 'service' && warehouse) throw { code: 'SERVICE_HAS_WAREHOUSE', params };
    const isFor = named.get(line.sales_order_line || line.work_order_material);
    if (isFor && isFor.item !== item.id) {
      const of = isFor.sales_order ? 'sales_order' : 'work_order';
      const order = (await byId('erp_' + of, [isFor[of]])).get(isFor[of]);
      const other = (await byId('erp_item', [isFor.item])).get(isFor.item);
      throw { code: 'REQUESTED_FOR_ANOTHER_ITEM', params: { ...params, order: order.order_number, order_line: String(isFor.line_number), other_item: other.code } };
    }
    if (line.settled) {
      worked.push({ id: line.id });
      continue;
    }
    if (line.base_unit && line.base_unit !== item.base_unit) throw { code: 'BASE_UNIT_CHANGED', params };
    const unit = line.unit || item.base_unit;
    if (refuseUnit && unit !== item.base_unit && !units.has(item.id + '|' + unit))
      refuseUnit(params, unit, [item.base_unit, ...[...units.values()].filter((one) => one.item === item.id).map((one) => one.unit).sort()]);
    const { refusal, base_units_per_unit, base_quantity } = baseQuantity({ ...line, unit }, item, units.get(item.id + '|' + unit));
    if (refusal) throw refusal;
    worked.push({ id: line.id, unit, base_unit: item.base_unit, base_units_per_unit, base_quantity, ordered_quantity: 0, open_quantity: base_quantity });
  }
  return worked;
};
/** Nothing is open any more on a request that is rejected or closed. */
const endRequest = async (id) => {
  for (const line of await Line.find({ where: { purchase_request: id, open_quantity: { $gt: 0 } }, limit: 1000 })) await Line.update({ id: line.id, open_quantity: 0 });
};
`;

/** The body of such a button, and what these texts refuse with: the platform asks for each code that is in the body. */
export const requestButtonBody = (source: string) => ({
  language: 'js' as const,
  source: QUANTITIES + READING + REQUESTED + REQUEST_BUTTONS + source,
  capabilities: ['api.read' as const, 'api.write' as const, 'api.transaction' as const],
  timeoutMs: 30_000,
});
export const REQUEST_BUTTON_REFUSALS = [
  'DOCUMENT_NOT_FOUND', 'DOCUMENT_BUSY', 'REQUEST_IS_DRAFT', 'REQUEST_IS_SUBMITTED', 'REQUEST_IS_REJECTED', 'REQUEST_IS_CLOSED',
  'REQUESTED_NOTHING', 'REQUESTED_WAREHOUSE_INACTIVE', 'REQUESTED_FOR_ANOTHER_ITEM', 'ORDERED_ITEM_INACTIVE', 'SERVICE_HAS_WAREHOUSE', 'BASE_UNIT_CHANGED',
  'QUANTITY_NOT_ABOVE_ZERO', 'UNIT_NOT_OF_ITEM', 'TOO_MANY_DECIMALS', 'NOT_WHOLE', 'ROUNDS_TO_ZERO',
] as const satisfies RefusalCode[];

/**
 * For the actions that write requests, behind `READING`: `makeRequests(lines)` makes a draft request of whoever presses, and a further one after 500
 * lines. The lines pass their hook by, so they come with what it does: item, quantity, unit and base unit.
 */
export const MAKE_REQUESTS = `
const makeRequests = async (lines) => {
  const made = [];
  for (const some of inChunks(lines, 500)) {
    const { id } = await ctx.api.object('erp_purchase_request').insert({ owner_id: ctx.user.id, last_line_number: some.length });
    const { request_number } = await ctx.api.object('erp_purchase_request').findOne({ where: { id } });
    for (const page of inChunks(some.map((line, i) => ({ ...line, purchase_request: id, line_number: i + 1 })), 100))
      await ctx.api.object('erp_purchase_request_line').insert(page);
    made.push({ id, request: request_number, lines: String(some.length) });
  }
  return made;
};
`;
