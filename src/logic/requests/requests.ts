import type { AppRecord, AppRecordWrite } from '@objectstack/spec/data';
import type { Ctx, LineHook, Row } from '../context.js';
import type { LineOfDraft } from '../drafts.js';
import { searchTextOf } from '../orders/search-text.js';
import { baseQuantity, fromWhole, whole } from '../quantities.js';
import { allOf, byId, inChunks, rowsById } from '../records.js';

/**
 * What orders and requests share: rule 46 of docs/stages/02/design.md.
 *
 * - `takeRequestLines`: step 2 of the *Order of writes*. Holds the requests of these lines until the transaction ends, by a write that changes
 *   nothing, sorted by id. Answers the lines and their requests as they are then. Purchase orders are taken before, sales orders after.
 * - `requestedBy`: the same for the request lines that the lines of an order name.
 * - `writeRequested`: step 5, after the order lines. *Ordered* and *open* of these lines, from all purchase order lines that name them.
 *   `saved` is a line of a draft order that its hook has not written yet, as it will be: with the link it will have, or none.
 * - `namedByOrders`: those of the request lines that a purchase order names which is not cancelled.
 * - `orderNaming`: the number of a purchase order that is not cancelled and names one of the request lines, or undefined.
 */

/** The other units of these items, by item and unit: 'item|unit'. */
export const unitsOf = async (ctx: Ctx, items: string[]) => {
  const units = new Map<string, AppRecord<'erp_item_unit'>>();
  for (const some of inChunks([...new Set(items)], 100))
    for (const unit of await ctx.api.object('erp_item_unit').find({ where: { item: { $in: some } }, limit: 5000 })) units.set(unit.item + '|' + unit.unit, unit);
  return units;
};

/** Lines of requests that are held, and their requests. */
export interface TakenRequests {
  lines: Map<string, AppRecord<'erp_purchase_request_line'>>;
  requests: Map<string, AppRecord<'erp_purchase_request'>>;
}
export const takeRequestLines = async (ctx: Ctx, ids: (string | null | undefined)[]): Promise<TakenRequests> => {
  const requests: TakenRequests['requests'] = new Map();
  const Request = ctx.api.object('erp_purchase_request');
  const named = await byId(ctx, 'erp_purchase_request_line', ids);
  for (const id of [...new Set([...named.values()].map((line) => line.purchase_request))].sort()) {
    for (let tries = 1; ; tries++) {
      const request = await Request.findOne({ where: { id } });
      if (!request) break; // deleted meanwhile, and its lines with it
      const { status } = request;
      if ((await Request.update({ status }, { multi: true, where: { id, status } })) === 1) {
        // Read again: another action may have changed it, and not its status, while this one waited.
        requests.set(id, (await Request.findOne({ where: { id } }))!);
        break;
      }
      if (tries === 100) throw { code: 'DOCUMENT_BUSY', params: { document: request.request_number! } };
    }
  }
  return { lines: requests.size ? await byId(ctx, 'erp_purchase_request_line', ids) : new Map(), requests };
};

export const requestedBy = async (ctx: Ctx, purchase_order: string) => {
  const naming = await ctx.api.object('erp_purchase_order_line').find({
    where: { purchase_order, purchase_request_line: { $ne: null } }, fields: ['id', 'purchase_request_line'], limit: 1000,
  });
  return takeRequestLines(ctx, naming.map((line) => line.purchase_request_line));
};

/** What counts of a purchase order line that names a request line. */
interface OrderLineAsked {
  id?: string;
  purchase_request_line?: string | null;
  ordered_quantity?: number | null;
  delivered_quantity?: number | null;
  returned_quantity?: number | null;
}
/** All lines of purchase orders that name one of these request lines, and their orders. */
export const orderLinesNaming = async (ctx: Ctx, request_lines: string[]) => {
  const naming: AppRecord<'erp_purchase_order_line'>[] = [];
  for (const some of inChunks(request_lines, 100))
    for (let page: AppRecord<'erp_purchase_order_line'>[] | undefined; !page || page.length === 1000; naming.push(...page))
      page = await ctx.api.object('erp_purchase_order_line').find({
        where: { purchase_request_line: { $in: some }, ...(page ? { id: { $gt: page[page.length - 1].id } } : {}) },
        orderBy: [{ field: 'id', order: 'asc' }], limit: 1000,
        fields: ['id', 'purchase_order', 'purchase_request_line', 'ordered_quantity', 'delivered_quantity', 'returned_quantity', 'confirmed', 'item', 'quantity', 'unit'],
      });
  return { naming, orders: await byId(ctx, 'erp_purchase_order', naming.map((line) => line.purchase_order)) };
};
/** What a line of an order in this state counts for in the *ordered* of the request line that it names, as a whole number. */
export const countedOf = ({ ordered_quantity, delivered_quantity, returned_quantity }: OrderLineAsked, status: string | null) =>
  status === 'cancelled' ? 0 : status === 'closed' ? whole(delivered_quantity) - whole(returned_quantity) : whole(ordered_quantity || 0);

export const writeRequested = async (ctx: Ctx, { lines, requests }: TakenRequests, saved?: OrderLineAsked) => {
  if (!lines.size) return;
  const { naming, orders } = await orderLinesNaming(ctx, [...lines.keys()]);
  const sums = new Map<string, number>();
  const count = (line: OrderLineAsked, status: string | null) => sums.set(line.purchase_request_line!, (sums.get(line.purchase_request_line!) || 0) + countedOf(line, status));
  for (const line of naming) if (!saved || line.id !== saved.id) count(line, orders.get(line.purchase_order)!.status);
  if (saved && saved.purchase_request_line) count(saved, 'draft');
  for (const id of [...lines.keys()].sort()) {
    const line = lines.get(id)!;
    if (line.base_quantity == null) continue; // a line without an item, and nobody orders it
    const ordered = sums.get(id) || 0;
    const open = requests.get(line.purchase_request)!.status === 'submitted' ? Math.max(0, whole(line.base_quantity) - ordered) : 0;
    if (line.ordered_quantity == null || whole(line.ordered_quantity) !== ordered || line.open_quantity == null || whole(line.open_quantity) !== open)
      await ctx.api.object('erp_purchase_request_line').update({ id, ordered_quantity: fromWhole(ordered), open_quantity: fromWhole(open) });
  }
};

export const orderNaming = async (ctx: Ctx, request_line: string | { $in: string[] } | { purchase_request: string }) => {
  const where = { purchase_request_line: request_line, purchase_order: { status: { $ne: 'cancelled' as const } } };
  const naming = await ctx.api.object('erp_purchase_order_line').findOne({ where });
  return naming && (await ctx.api.object('erp_purchase_order').findOne({ where: { id: naming.purchase_order } }))!.order_number;
};

export const namedByOrders = async (ctx: Ctx, request_lines: string[]) => {
  const named = new Set<string>();
  for (const some of inChunks(request_lines, 100))
    for (const { purchase_request_line } of await allOf(ctx, 'erp_purchase_order_line', { purchase_request_line: { $in: some }, purchase_order: { status: { $ne: 'cancelled' } } }, ['purchase_request_line']))
      named.add(purchase_request_line!);
  return named;
};

/**
 * For Post and Reverse of a receipt or its return, with the lines of purchase orders by id and their orders, which are taken: `writeRequested` gets the
 * answer. Rule 46: of a closed order, what was received and has not gone back counts as ordered. On a live order these change nothing of it.
 */

export const requestedOfClosed = (ctx: Ctx, named: Map<string, Row>, orders: Map<string, { status: string | null }>) =>
  takeRequestLines(ctx, [...named.values()].filter((line) => orders.get(line.purchase_order)!.status === 'closed').map((line) => line.purchase_request_line));

/** For Confirm and for the hook of the line: only a submitted request is ordered from. `params` has the `line`. */

export const refuseRequest = (params: Record<string, string>, { request_number: request, status }: AppRecord<'erp_purchase_request'>) => {
  if (status !== 'submitted') throw { code: 'REQUEST_NOT_OPEN', reason: status, params: { ...params, request } };
};

/**
 * Rule 46, for the hook of a purchase order line: a person saves one for another request line, or for none, or deletes one. `line` is the line as it will be, and
 * `before` as it was.
 */
export const requestOfLine = async (ctx: LineHook, { line, before }: Pick<LineOfDraft, 'line' | 'before'>) => {
  const wasFor: string | null = before?.purchase_request_line || null;
  const isFor: string | null = (ctx.event !== 'beforeDelete' && line.purchase_request_line) || null;
  // One that is deleted too: it can come back from the recycle bin, and it is kept there as this leaves it.
  if (ctx.event === 'beforeDelete' && before.confirmed) await ctx.api.object('erp_purchase_order_line').update({ id: before.id, asks_request_anew: true });
  if (wasFor === isFor) return;
  if (ctx.event === 'beforeUpdate') ctx.input.asks_request_anew = true;
  const taken = await takeRequestLines(ctx, [wasFor, isFor]);
  const asked = isFor && taken.lines.get(isFor);
  if (asked) refuseRequest({ line: String(line.line_number) }, taken.requests.get(asked.purchase_request)!);
  await writeRequested(ctx, taken, { ...line, id: before?.id, purchase_request_line: isFor });
};

/** The same for a line that came back from the recycle bin: what it has ordered counts again. */
export const requestOfRestoredLine = async (ctx: Ctx, line: { purchase_request_line?: string | null }) => writeRequested(ctx, await takeRequestLines(ctx, [line.purchase_request_line]));

type Status = 'draft' | 'submitted' | 'rejected' | 'closed';
/** Step 1 of a button of a request. Changes the status, or refuses with the one it has. With the same status twice it holds the request. */
export const move = async (ctx: Ctx, id: string, from: Status, to: Status, values: AppRecordWrite<'erp_purchase_request'> = {}) => {
  const moved = (await ctx.api.object('erp_purchase_request').update({ status: to, ...values }, { multi: true, where: { id, status: from } })) === 1;
  const request = await ctx.api.object('erp_purchase_request').findOne({ where: { id } });
  if (!request) throw { code: 'DOCUMENT_NOT_FOUND' };
  if (moved) return request;
  const code = { draft: 'REQUEST_IS_DRAFT', submitted: 'REQUEST_IS_SUBMITTED', rejected: 'REQUEST_IS_REJECTED', closed: 'REQUEST_IS_CLOSED' }[request.status!];
  throw { code, params: { document: request.request_number! } };
};

/** A line as Submit and *Set Item* look at it. The item of one that is `settled` stays, and so does all that was worked out for it. */
type LineToWorkOut = Pick<AppRecord<'erp_purchase_request_line'>, 'id' | 'line_number' | 'quantity'> &
  Partial<Pick<AppRecord<'erp_purchase_request_line'>, 'item' | 'warehouse' | 'unit' | 'base_unit' | 'sales_order_line' | 'work_order_material'>> & { settled?: boolean };
/** What Submit asks of a line, and *Set Item*. Answers for each line what is kept on it: rule 46. Of a line that is `settled` that is what it has, and only what it is found by is written anew. */
export const workOut = async (
  ctx: Ctx, request_number: string, lines: LineToWorkOut[], refuseUnit?: (params: Record<string, string>, unit: string, units: string[]) => void,
): Promise<({ id: string } & AppRecordWrite<'erp_purchase_request_line'>)[]> => {
  const items = await byId(ctx, 'erp_item', lines.map((line) => line.item));
  const warehouses = await byId(ctx, 'erp_warehouse', lines.map((line) => line.warehouse));
  const named = new Map<string, Row>([
    ...(await rowsById(ctx, 'erp_sales_order_line', lines.map((line) => line.sales_order_line))), ...(await rowsById(ctx, 'erp_work_order_material', lines.map((line) => line.work_order_material))),
  ]);
  const units = await unitsOf(ctx, [...items.keys()]);
  const worked: ({ id: string } & AppRecordWrite<'erp_purchase_request_line'>)[] = [];
  for (const line of lines) {
    const item = items.get(line.item!);
    const warehouse = warehouses.get(line.warehouse!);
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
    const isFor = named.get((line.sales_order_line || line.work_order_material)!);
    if (isFor && isFor.item !== item.id) {
      const of = isFor.sales_order ? 'sales_order' : 'work_order';
      const order = (await rowsById(ctx, 'erp_' + of, [isFor[of]])).get(isFor[of])!;
      const other = (await byId(ctx, 'erp_item', [isFor.item])).get(isFor.item)!;
      throw { code: 'REQUESTED_FOR_ANOTHER_ITEM', params: { ...params, order: order.order_number, order_line: String(isFor.line_number), other_item: other.code } };
    }
    if (line.settled) {
      worked.push({ id: line.id, search_text: searchTextOf(request_number, item) });
      continue;
    }
    if (line.base_unit && line.base_unit !== item.base_unit) throw { code: 'BASE_UNIT_CHANGED', params };
    const unit = line.unit || item.base_unit;
    if (refuseUnit && unit !== item.base_unit && !units.has(item.id + '|' + unit))
      refuseUnit(params, unit, [item.base_unit, ...[...units.values()].filter((one) => one.item === item.id).map((one) => one.unit).sort()]);
    const { refusal, base_units_per_unit, base_quantity } = baseQuantity({ ...line, unit }, item, units.get(item.id + '|' + unit));
    if (refusal) throw refusal;
    worked.push({ id: line.id, unit, base_unit: item.base_unit, base_units_per_unit, base_quantity, ordered_quantity: 0, open_quantity: base_quantity, search_text: searchTextOf(request_number, item) });
  }
  return worked;
};

/** Nothing is open any more on a request that is rejected or closed. */
export const endRequest = async (ctx: Ctx, id: string) => {
  for (const line of await ctx.api.object('erp_purchase_request_line').find({ where: { purchase_request: id, open_quantity: { $gt: 0 } }, limit: 1000 })) await ctx.api.object('erp_purchase_request_line').update({ id: line.id, open_quantity: 0 });
};

/**
 * For the actions that write requests: makes a draft request of whoever presses, and a further one after 500
 * lines. The lines pass their hook by, so they come with what it does: item, quantity, unit and base unit.
 */

export const makeRequests = async (ctx: Ctx, lines: AppRecordWrite<'erp_purchase_request_line'>[]) => {
  const made: { id: string; request: string; lines: string }[] = [];
  for (const some of inChunks(lines, 500)) {
    const { id } = await ctx.api.object('erp_purchase_request').insert({ owner_id: ctx.user!.id, last_line_number: some.length });
    const { request_number } = (await ctx.api.object('erp_purchase_request').findOne({ where: { id } }))!;
    for (const page of inChunks(some.map((line, i) => ({ ...line, purchase_request: id, line_number: i + 1 })), 100))
      await ctx.api.object('erp_purchase_request_line').insert(page);
    made.push({ id, request: request_number!, lines: String(some.length) });
  }
  return made;
};
