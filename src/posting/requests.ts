import type { RefusalCode } from './refusals.js';

/** For a body that has not the posting routine in front, which brings its own: `inChunks` and `byId`. And `unitsOf(items)`, and
 * `compare` by UTF-16 code unit, never by the collation of the database. */
export const READING = `
const inChunks = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
const byId = async (object, ids) => {
  const found = new Map();
  for (const some of inChunks([...new Set(ids.filter(Boolean))], 100))
    for (const record of await ctx.api.object(object).find({ where: { id: { $in: some } }, limit: 100 })) found.set(record.id, record);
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
 * - `writeRequested(taken, saved)`: step 5, after the order lines. *Ordered* and *open* of these lines, from all purchase order lines that name them.
 *   `saved` is a line of a draft order that its hook has not written yet, as it will be: with the link it will have, or none.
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
export const REQUEST_BUTTON_REFUSALS = [
  'DOCUMENT_NOT_FOUND', 'DOCUMENT_BUSY', 'REQUEST_IS_DRAFT', 'REQUEST_IS_SUBMITTED', 'REQUEST_IS_REJECTED', 'REQUEST_IS_CLOSED',
  'REQUESTED_NOTHING', 'REQUESTED_WAREHOUSE_INACTIVE', 'REQUESTED_FOR_ANOTHER_ITEM', 'ORDERED_ITEM_INACTIVE', 'SERVICE_HAS_WAREHOUSE', 'BASE_UNIT_CHANGED',
  'QUANTITY_NOT_ABOVE_ZERO', 'UNIT_NOT_OF_ITEM', 'TOO_MANY_DECIMALS', 'NOT_WHOLE', 'ROUNDS_TO_ZERO',
] as const satisfies RefusalCode[];
