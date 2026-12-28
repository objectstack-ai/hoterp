import type { AppRecord } from '@objectstack/spec/data';
import { rowsOf, type Ctx, type Row } from '../context.js';
import { askedQuantity, leftBeside, whole } from '../quantities.js';
import { byId, compare, inChunks, rowsById } from '../records.js';
import { unitsOf } from '../requests/requests.js';
import { projectedIn, suggestedBy } from './projected.js';
import { placeOf, type Place } from './reserved.js';

/**
 * What *Order*, *Request* and *Make* on ticked reorder levels share: rules 47 and 49 of docs/stages/02/design.md, and 128 of docs/stages/04/design.md.
 *
 * `lowLevels` runs in the transaction of the action and answers each level, by item and warehouse: `place` with their codes, its `item`, the
 * `quantity` that is still to ask for, whether the item is `planned` by need, and the numbers of the `drafts` that ask for some of it. The quantity is null for a level that is not low now or whose item is planned, and zero or
 * less when drafts have it all. What the last hourly check found is not looked at.
 *
 * The levels are taken first, by a write that changes nothing (*Order of writes*). So of two people who press at once the second waits, then finds the
 * draft of the first. Taking them in the order of their ids keeps two who ticked the same levels from blocking each other.
 *
 * What a draft asks for is `askedQuantity` of its line, with what the unit holds today, so 2.5 pieces are asked for although Submit would refuse them. These are the lines of draft requests, and those of draft orders that were never confirmed, also on an order that was reopened. A line that
 * was confirmed is in *projected* already, and so is one that is for a request line. Of work orders it is those that were never released, with their quantity.
 */

const takeLevels = async (ctx: Ctx, ticked: string[]) => {
  const Level = ctx.api.object('erp_reorder_level');
  const ids = [...new Set(ticked)].sort(compare);
  const found = await byId(ctx, 'erp_reorder_level', ids);
  for (const id of ids) {
    for (let tries = 1; ; tries++) {
      const level = tries === 1 ? found.get(id) : await Level.findOne({ where: { id } });
      if (!level) throw { code: 'DOCUMENT_NOT_FOUND' };
      if ((await Level.update({ target: level.target }, { multi: true, where: { id, target: level.target } })) === 1) break;
      if (tries === 100) throw { code: 'DOCUMENT_BUSY', params: { document: level.name! } };
    }
  }
  // Read again: somebody may have changed one while this waited.
  return [...(await byId(ctx, 'erp_reorder_level', ids)).values()];
};

const DRAFTS = [
  { object: 'erp_purchase_order_line', of: 'purchase_order', number: 'order_number', where: { purchase_order: { status: 'draft' }, confirmed: { $ne: true }, purchase_request_line: null } },
  { object: 'erp_purchase_request_line', of: 'purchase_request', number: 'request_number', where: { purchase_request: { status: 'draft' } } },
] as const;

const askedByDrafts = async (ctx: Ctx, places: Place[], items: Map<string, AppRecord<'erp_item'>>) => {
  const asked = new Map<string, { quantity: bigint; drafts: Set<string> }>();
  const seen: string[] = [];
  const see = ({ id, updated_at }: Row) => seen.push(id + ' ' + new Date(updated_at).getTime());
  const oneOf = (values: string[]) => ({ $in: [...new Set(values)] });
  const add = (place: string, quantity: bigint, draft: string, row: Row) => {
    if (!asked.has(place)) asked.set(place, { quantity: 0n, drafts: new Set() });
    asked.get(place)!.quantity += quantity;
    asked.get(place)!.drafts.add(draft);
    see(row);
  };
  /** The rows of these places, whatever the two fields are called there. */
  const rowsAt = async (object: string, where: Record<string, unknown>, fields: string[], [item, warehouse] = ['item', 'warehouse']) => {
    const rows: Row[] = [];
    const there = (row: Row) => placeOf({ item: row[item], warehouse: row[warehouse] });
    for (const some of inChunks(places, 100)) {
      const wanted = new Set(some.map(placeOf));
      const at = { [item]: oneOf(some.map((place) => place.item)), [warehouse]: oneOf(some.map((place) => place.warehouse)) };
      for (let last = ''; ; ) {
        const page = await rowsOf(ctx, object).find({
          where: { ...where, ...at, id: { $gt: last } }, orderBy: [{ field: 'id', order: 'asc' }], limit: 1000, fields: ['id', 'quantity', 'updated_at', item, warehouse, ...fields],
        });
        rows.push(...page.filter((row) => wanted.has(there(row))));
        if (page.length < 1000) break;
        last = page[page.length - 1].id;
      }
    }
    return rows;
  };
  for (const { object, of, number, where } of DRAFTS) {
    const lines = await rowsAt(object, where, ['line_number', 'unit', of]);
    const units = await unitsOf(ctx, lines.filter((line) => line.unit !== items.get(line.item)!.base_unit).map((line) => line.item));
    const documents = await rowsById(ctx, 'erp_' + of, lines.map((line) => line[of]));
    for (const line of lines) {
      const asks = askedQuantity(line as Row & { line_number: number; quantity: number }, items.get(line.item)!, units.get(line.item + '|' + line.unit));
      if (asks) add(placeOf(line as Row & Place), asks, documents.get(line[of])![number], line);
    }
  }
  for (const order of await rowsAt('erp_work_order', { status: 'draft', first_released_at: null }, ['order_number'], ['product', 'product_warehouse']))
    if (whole(order.quantity) > 0) add(placeOf({ item: order.product, warehouse: order.product_warehouse }), BigInt(whole(order.quantity)) * 100000n, order.order_number, order);
  // Not asked by a draft: what is requested, for `sameDrafts`.
  for (const line of await rowsAt('erp_purchase_request_line', { open_quantity: { $gt: 0 } }, [])) see(line);
  return { asked, seen: seen.sort(compare).join() };
};

/**
 * Two things that are read one after the other, as if at once: when the first is no longer the same afterwards, both are read again. After five times it
 * is left at that.
 */
export const readTogether = async <First, Second>(readFirst: () => Promise<First>, readSecond: () => Promise<Second>, same: (one: First, other: First) => boolean): Promise<[First, Second]> => {
  let first = await readFirst();
  for (let tries = 1; ; tries++) {
    const second = await readSecond();
    if (tries === 5) return [first, second];
    const after = await readFirst();
    if (same(first, after)) return [first, second];
    first = after;
  }
};

/**
 * Whether the same drafts were read twice. A draft that is confirmed, submitted or released between the drafts and what is on its way would count twice, and one
 * that is withdrawn would count nowhere. The time of the last change tells of a request that was submitted and withdrawn again, or withdrawn and submitted again:
 * each writes its lines.
 */
const sameDrafts = (one: { seen: string }, other: { seen: string }) => one.seen === other.seen;

export const lowLevels = async (ctx: Ctx, ticked: string[], today: string) => {
  const levels = await takeLevels(ctx, ticked);
  const items = await byId(ctx, 'erp_item', levels.map((level) => level.item));
  const warehouses = await byId(ctx, 'erp_warehouse', levels.map((level) => level.warehouse));
  levels.sort((a, b) => compare(items.get(a.item)!.code, items.get(b.item)!.code) || compare(warehouses.get(a.warehouse)!.code, warehouses.get(b.warehouse)!.code));
  const [{ asked }, stock] = await readTogether(() => askedByDrafts(ctx, levels, items), () => projectedIn(ctx, levels, today), sameDrafts);
  return levels.map((level) => {
    const item = items.get(level.item)!;
    const warehouse = warehouses.get(level.warehouse)!;
    const place = { item: item.code, warehouse: warehouse.code };
    const planned = item.planned_by === 'need'; // rule 251 of docs/stages/05/design.md
    const suggested = planned || item.active === false || warehouse.active === false ? null : suggestedBy(level, stock.get(placeOf(level))!.projected);
    const { quantity: there, drafts } = asked.get(placeOf(level)) ?? { quantity: 0n, drafts: new Set<string>() };
    // Up to the item's decimals: a target of 100.5 pieces is reached with 101, and Confirm refuses half a piece.
    return { level, item, place, planned, quantity: suggested === null ? null : leftBeside(suggested, there, item), drafts: [...drafts].sort(compare) };
  });
};

/** An item and a warehouse by their codes. */
type PlaceByCode = { item: string; warehouse: string };

/** How the answers of *Order* and *Request* name what they leave out: at most twenty, and how many more. Undefined when there is nothing. */

export const listed = (names: string[]) => names.slice(0, 20).join(', ') + (names.length > 20 ? ' (+' + (names.length - 20) + ')' : '');

export const named = (places: PlaceByCode[]) => (places.length ? listed(places.map(({ item, warehouse }) => item + ' @ ' + warehouse)) : undefined);

/** For a table of the answer: what drafts ask for, each with their numbers. Undefined when there is nothing. */
export const withDrafts = <One extends { drafts: string[] }>(some: One[]) => (some.length ? some.map((one) => ({ ...one, drafts: one.drafts.join(', ') })) : undefined);

/** Of the levels that something is asked for, those that drafts ask for too: only the rest is asked for. */
export const partlyOnDrafts = (levels: { place: PlaceByCode; drafts: string[] }[]) => withDrafts(levels.filter(({ drafts }) => drafts.length).map(({ place, drafts }) => ({ ...place, drafts })));

export const allDrafts = (left: { drafts: string[] }[]) => listed([...new Set(left.flatMap(({ drafts }) => drafts))].sort(compare));
