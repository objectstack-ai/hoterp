import type { AppFieldName, AppObjectName, AppWhere } from '@objectstack/spec/data';
import { rowsOf, type Ctx } from '../context.js';
import { dayText } from '../days.js';
import { inDecimals, whole } from '../quantities.js';
import { allOf, byId, inChunks } from '../records.js';
import { refuseAll, type Finding } from '../refusals.js';
import { inTurn } from './in-turn.js';
import { namesOf } from './names.js';
import type { PostingRow } from './posting.js';

/**
 * How much of an item is reserved in a warehouse, how much can be used there, and rule 42 of docs/stages/02/design.md, which compares the
 * two.
 *
 * **One place answers how much is reserved**, for lines of sales orders and for materials of work orders (rule 124 of docs/stages/04/design.md). Every rule, list
 * and later stage takes the sum from here.
 *
 * Read both after the lock rows are written (*Order of writes*, step 4). Quantities are whole numbers, see `quantities.ts`.
 */

/** A line of a sales order or a material of a work order that has something reserved. */
export interface Holding extends Place {
  id: string;
  line_number: number;
  sales_order?: string;
  promised_on?: string | null;
  work_order?: string;
  reserved_quantity: number;
}

export interface Place {
  item: string;
  warehouse: string;
}

/** What a posting gives back of its own reservations: rule 44, and rule 42 for goods that go back to a supplier. */
export interface Release extends Place {
  /** The sales order line or the material of a work order, and how much of its reservation, as a whole number. */
  order_line: string;
  quantity: number;
  /** Rule 42 for goods that were bought for the line: `quantity` is the most it may give back, and `refuseReserved` lowers it to what is needed. */
  if_needed?: boolean;
}

/** What has something reserved, and the fields of it that say whose turn it is. */
const HOLDERS = { erp_sales_order_line: ['sales_order', 'promised_on'], erp_work_order_material: ['work_order'] } as const;
type Holder = keyof typeof HOLDERS;
const HOLDING = /* @__PURE__ */ Object.keys(HOLDERS) as Holder[];

export const placeOf = (row: Place) => row.item + '|' + row.warehouse;

/** A row of sums: of a place, and of whatever else they are added up by. */
type SumRow = Record<string, any> & Place;
interface Counting<O extends AppObjectName> {
  by?: AppFieldName<O>[];
  counting?: (rows: SumRow[]) => SumRow[] | Promise<SumRow[]>;
  place?: [string, string];
}
/**
 * Several sums of the rows of each place, in the order of the fields. With "by" they are added up by that field first, and "counting" says which of these count. "place" has the
 * two fields that name the place, where they are called something else.
 */
export const sumsByPlace = async <O extends AppObjectName>(
  ctx: Ctx, object: O, fields: AppFieldName<O>[], unit: AppFieldName<O>, places: Place[], where: AppWhere<O>,
  { by = [], counting = (rows) => rows, place: [item, warehouse] = ['item', 'warehouse'] }: Counting<O> = {},
) => {
  // As many at a time as the hourly check reads levels: each of its sums is one query for them, and with 100 it took a fifth longer.
  const sums = new Map<string, number[]>();
  const oneOf = (values: string[]) => ({ $in: [...new Set(values)] });
  for (const some of inChunks([...new Map(places.map((place) => [placeOf(place), place])).values()], 200)) {
    const mine = new Set(some.map(placeOf)); // the answer also has an item of one place in the warehouse of another, which may be asked for in another round
    const rows = await rowsOf(ctx, object).aggregate({
      where: { [item]: oneOf(some.map((place) => place.item)), [warehouse]: oneOf(some.map((place) => place.warehouse)), ...where },
      groupBy: [item, warehouse, unit, ...by], // one unit for each item; the platform adds no quantities without it
      aggregations: fields.map((field) => ({ function: 'sum', field, alias: 'sum_' + field })),
    });
    const ofPlace = rows.map((row) => ({ ...row, item: row[item], warehouse: row[warehouse] }));
    for (const row of await counting(ofPlace.filter((row) => mine.has(placeOf(row))))) {
      const before = sums.get(placeOf(row));
      sums.set(placeOf(row), fields.map((field, i) => (before ? before[i] : 0) + whole(row['sum_' + field] || 0)));
    }
  }
  return sums;
};

export const sumByPlace = async <O extends AppObjectName>(
  ctx: Ctx, object: O, field: AppFieldName<O>, unit: AppFieldName<O>, places: Place[], where: AppWhere<O>, options?: Counting<O>,
) => new Map([...(await sumsByPlace(ctx, object, [field], unit, places, where, options))].map(([place, [sum]]) => [place, sum]));

/** Sums of what is reserved, by `item|warehouse`. A place of which nothing is reserved is not in the Map. */
export const reservedIn = async (ctx: Ctx, places: Place[]): Promise<Map<string, number>> => {
  const sums = new Map<string, number>();
  for (const object of HOLDING)
    for (const [place, sum] of await sumByPlace(ctx, object, 'reserved_quantity', 'base_unit', places, { reserved_quantity: { $gt: 0 } })) sums.set(place, (sums.get(place) || 0) + sum);
  return sums;
};

/**
 * What is on hand, and what of it waits for inspection and is held, by `item|warehouse`, over all batches that have not expired today and are not blocked.
 *
 * ⛔ No condition on what the batch says: for a job the platform may ask for the batches first, and that ends at a thousand.
 */
export const goodStockIn = async (ctx: Ctx, places: Place[], today: string) => {
  const counting = async (rows: SumRow[]) => {
    const unusable = new Set<string>();
    for (const ids of inChunks([...new Set(rows.map((row) => row.batch).filter(Boolean))], 500)) {
      const where = { id: { $in: ids }, $or: [{ blocked_since: { $ne: null } }, { expires_on: { $lt: today } }] };
      for (const { id } of await ctx.api.object('erp_batch').find({ where, fields: ['id'], limit: 500 })) unusable.add(id);
    }
    return rows.filter((row) => !unusable.has(row.batch));
  };
  const sums = await sumsByPlace(ctx, 'erp_stock_balance', ['on_hand', 'waiting', 'held'], 'unit', places, { on_hand: { $gt: 0 } }, { by: ['batch'], counting });
  return new Map([...sums].map(([place, [on_hand, waiting, held]]) => [place, { on_hand, waiting, held }]));
};

/**
 * Sums of what can be used, by `item|warehouse`: what is on hand less what waits for inspection and what is held, over all batches that have not expired today and are
 * not blocked (rule 204 of docs/stages/06-quality/design.md).
 */
export const usableIn = async (ctx: Ctx, places: Place[], today: string) =>
  new Map([...(await goodStockIn(ctx, places, today))].map(([place, { on_hand, waiting, held }]) => [place, on_hand - waiting - held]));

/** Every place of which something is reserved, with how much: `reservedIn` for whoever does not know the places. `where` narrows the lines and materials. */
export const reservedPlaces = async (ctx: Ctx, where: Record<string, unknown> = {}) => {
  const places = new Map<string, Place & { reserved: number }>();
  for (const object of HOLDING)
    for (const { item, warehouse, sum } of await rowsOf(ctx, object).aggregate({
      where: { reserved_quantity: { $gt: 0 }, ...where },
      groupBy: ['item', 'warehouse', 'base_unit'],
      aggregations: [{ function: 'sum', field: 'reserved_quantity', alias: 'sum' }],
    })) places.set(placeOf({ item, warehouse }), { item, warehouse, reserved: whole(sum) + (places.get(placeOf({ item, warehouse }))?.reserved || 0) });
  return [...places.values()];
};

/**
 * What a posting may still take out of each of these places without going below what is reserved for others, by `item|warehouse`: what can be used there,
 * less what is reserved, and more by what the posting releases of its own. Below zero where more is reserved than there is.
 */
export const freeIn = async (ctx: Ctx, places: Place[], today: string, releases: Release[]): Promise<Map<string, number>> => {
  const usable = await usableIn(ctx, places, today);
  const reserved = await reservedIn(ctx, places);
  const free = new Map(places.map((place) => [placeOf(place), (usable.get(placeOf(place)) || 0) - (reserved.get(placeOf(place)) || 0)]));
  for (const release of releases) if (free.has(placeOf(release))) free.set(placeOf(release), free.get(placeOf(release))! + release.quantity);
  return free;
};

/** The lines of sales orders and the materials of work orders that hold something in these places, as `inTurn` takes them and with what they hold. */
export const holdingIn = async (ctx: Ctx, places: Place[]): Promise<Holding[]> => {
  const wanted = new Set(places.map(placeOf));
  const holding: Holding[] = [];
  for (const some of inChunks(places, 100))
    for (const object of HOLDING) {
      const where = { item: { $in: some.map(({ item }) => item) }, warehouse: { $in: some.map(({ warehouse }) => warehouse) }, reserved_quantity: { $gt: 0 } };
      const lines = (await allOf(ctx, object, where, ['line_number', 'item', 'warehouse', 'reserved_quantity', ...HOLDERS[object]] as AppFieldName<Holder>[])) as Holding[];
      holding.push(...lines.filter((line) => wanted.has(placeOf(line))));
    }
  return holding;
};

/** The orders that hold a place, in the order of rule 43, without what the posting itself gives back by line. More than ten end with a sign. */
const holdersOf = async (ctx: Ctx, place: Place, given: Map<string, number>) => {
  const holding = (await holdingIn(ctx, [place])).filter((line) => whole(line.reserved_quantity) > (given.get(line.id) || 0));
  const numbers = [...new Set((await inTurn(ctx, holding)).map(({ order_number }) => order_number))];
  return [...numbers.slice(0, 10), ...(numbers.length > 10 ? ['…'] : [])].join(', ');
};

/**
 * Rule 42, step 4 of the posting routine, when the balances are written: refuses with RESERVED_FOR_OTHERS when the rows take more usable stock
 * out of a place than the posting releases there and leave less than is reserved. Every such place is named, with the orders that hold it. A
 * release that is `if_needed` gets here the quantity that the posting needs of it, so read it afterwards and not before.
 */
export const refuseReserved = async (ctx: Ctx, { today, rows, releases }: { today: string; rows: PostingRow[]; releases: Release[] }): Promise<void> => {
  // Nothing of what was bought for an order is given back until it turns out below that the posting needs it, also when nothing is looked at.
  const most = new Map(releases.filter(({ if_needed }) => if_needed).map((release) => [release, release.quantity]));
  for (const release of most.keys()) release.quantity = 0;
  // A count and scrap say what is already so, and so does who puts goods aside: those stay where they are. What a line takes out of a hold nobody could use.
  const asked = rows.filter(({ reason, quantity }) => reason !== 'count' && reason !== 'scrap' && quantity !== 0)
    .map(({ quantity, waiting = 0, held = 0, ...row }) => ({ ...row, usable: whole(quantity) - whole(waiting) - whole(held) }));
  if (!asked.some(({ usable }) => usable < 0)) return;
  const batches = await byId(ctx, 'erp_batch', asked.map(({ batch }) => batch), ['expires_on', 'blocked_since']);
  const taken = new Map<string, Place & { asked: number }>();
  for (const { item, warehouse, batch, usable } of asked) {
    const { expires_on, blocked_since } = batches.get(batch ?? '') ?? {};
    if (blocked_since || (expires_on && dayText(expires_on) < today)) continue;
    const key = placeOf({ item, warehouse });
    if (!taken.has(key)) taken.set(key, { item, warehouse, asked: 0 });
    taken.get(key)!.asked -= usable;
  }
  const places = [...taken.values()].filter((place) => place.asked > 0);
  if (!places.length) return;
  const reserved = await reservedIn(ctx, places);
  const usable = await usableIn(ctx, places, today);
  const refused: (Place & { asked: number; usable: number; reserved: number })[] = [];
  for (const place of places) {
    const own = releases.filter((release) => placeOf(release) === placeOf(place));
    const left = usable.get(placeOf(place)) || 0;
    let held = reserved.get(placeOf(place)) || 0;
    let beyond = place.asked;
    for (const { quantity } of own.filter(({ if_needed }) => !if_needed)) [held, beyond] = [held - quantity, beyond - quantity];
    // Of what was bought for an order, only as much as makes one of the two come out.
    for (const release of own.filter(({ if_needed }) => if_needed)) {
      release.quantity = Math.max(0, Math.min(most.get(release)!, beyond, held - left));
      [held, beyond] = [held - release.quantity, beyond - release.quantity];
    }
    if (beyond > 0 && left < held) refused.push({ ...place, usable: left + place.asked, reserved: held });
  }
  if (!refused.length) return;
  const given = new Map<string, number>();
  for (const { order_line, quantity } of releases) given.set(order_line, (given.get(order_line) || 0) + quantity);
  const names = await namesOf(ctx, refused);
  const found: Finding[] = [];
  for (const [i, place] of refused.entries()) {
    const { item, warehouse, decimals } = names[i];
    const [asked, usable, reserved] = [place.asked, place.usable, place.reserved].map((count) => inDecimals(count, decimals));
    found.push({ reason: 'item', params: { item, warehouse, asked, usable, reserved, orders: i < 5 ? await holdersOf(ctx, place, given) : '' } });
  }
  refuseAll('RESERVED_FOR_OTHERS', found);
};
