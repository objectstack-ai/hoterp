import { IN_TURN } from './in-turn.js';
import type { PostingRow } from './posting.js';

/**
 * How much of an item is reserved in a warehouse, how much can be used there, and rule 42 of docs/stages/02/design.md, which compares the
 * two. The source text is part of the posting routine, so every body that posts has it. ⛔ Never copy it by hand.
 *
 * **One text answers how much is reserved**, for lines of sales orders and for materials of work orders (rule 124 of docs/stages/04/design.md). Every rule, list
 * and later stage takes the sum from here.
 *
 * Read both after the lock rows are written (*Order of writes*, step 4). Quantities are whole numbers, see `quantities.ts`.
 */
export interface Reserved {
  /** Sums of what is reserved, by `item|warehouse`. A place of which nothing is reserved is not in the Map. */
  reservedIn(places: Place[]): Promise<Map<string, number>>;
  /**
   * Sums of what can be used, by `item|warehouse`: what is on hand less what waits for inspection and what is held, over all batches that have not expired today and are
   * not blocked (rule 204 of docs/stages/06-quality/design.md).
   */
  usableIn(places: Place[], today: string): Promise<Map<string, number>>;
  /** The same sums by themselves, of the same batches: on hand, and what of it waits for inspection and is held. */
  goodStockIn(places: Place[], today: string): Promise<Map<string, { on_hand: number; waiting: number; held: number }>>;
  /** Every place of which something is reserved, with how much: `reservedIn` for whoever does not know the places. `where` narrows the lines and materials. */
  reservedPlaces(where?: Record<string, unknown>): Promise<(Place & { reserved: number })[]>;
  /**
   * What a posting may still take out of each of these places without going below what is reserved for others, by `item|warehouse`: what can be used there,
   * less what is reserved, and more by what the posting releases of its own. Below zero where more is reserved than there is.
   */
  freeIn(places: Place[], today: string, releases: Release[]): Promise<Map<string, number>>;
  /**
   * Rule 42, step 4 of the posting routine, when the balances are written: refuses with RESERVED_FOR_OTHERS when the rows take more usable stock
   * out of a place than the posting releases there and leave less than is reserved. Every such place is named, with the orders that hold it. A
   * release that is `if_needed` gets here the quantity that the posting needs of it, so read it afterwards and not before.
   */
  refuseReserved(posting: { today: string; rows: PostingRow[]; releases: Release[] }): Promise<void>;
  /** The lines of sales orders and the materials of work orders that hold something in these places, as `inTurn` takes them and with what they hold. */
  holdingIn(places: Place[]): Promise<Holding[]>;
}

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
const HOLDERS = { erp_sales_order_line: ['sales_order', 'promised_on'], erp_work_order_material: ['work_order'] };

/**
 * `reservedIn`, `usableIn`, `goodStockIn` and `reservedPlaces` by themselves, for a body that only reads: what refuses a posting would have to be declared there too. It
 * goes behind `QUANTITIES` and needs `inChunks`.
 */
export const SUMS_BY_PLACE = `
const HOLDERS = ${JSON.stringify(HOLDERS)};
const placeOf = (row) => row.item + '|' + row.warehouse;
/**
 * Several sums of the rows of each place, in the order of the fields. With "by" they are added up by that field first, and "counting" says which of these count. "place" has the
 * two fields that name the place, where they are called something else.
 */
const sumsByPlace = async (object, fields, unit, places, where, { by = [], counting = (rows) => rows, place: [item, warehouse] = ['item', 'warehouse'] } = {}) => {
  // As many at a time as the hourly check reads levels: each of its sums is one query for them, and with 100 it took a fifth longer.
  const sums = new Map();
  const oneOf = (values) => ({ $in: [...new Set(values)] });
  for (const some of inChunks([...new Map(places.map((place) => [placeOf(place), place])).values()], 200)) {
    const mine = new Set(some.map(placeOf)); // the answer also has an item of one place in the warehouse of another, which may be asked for in another round
    const rows = await ctx.api.object(object).aggregate({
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
const sumByPlace = async (object, field, unit, places, where, options) => new Map([...(await sumsByPlace(object, [field], unit, places, where, options))].map(([place, [sum]]) => [place, sum]));
const reservedIn = async (places) => {
  const sums = new Map();
  for (const object of Object.keys(HOLDERS))
    for (const [place, sum] of await sumByPlace(object, 'reserved_quantity', 'base_unit', places, { reserved_quantity: { $gt: 0 } })) sums.set(place, (sums.get(place) || 0) + sum);
  return sums;
};
// ⛔ No condition on what the batch says: for a job the platform may ask for the batches first, and that ends at a thousand.
const goodStockIn = async (places, today) => new Map([...(await sumsByPlace('erp_stock_balance', ['on_hand', 'waiting', 'held'], 'unit', places, { on_hand: { $gt: 0 } }, {
  by: ['batch'],
  counting: async (rows) => {
    const unusable = new Set();
    for (const ids of inChunks([...new Set(rows.map((row) => row.batch).filter(Boolean))], 500)) {
      const where = { id: { $in: ids }, $or: [{ blocked_since: { $ne: null } }, { expires_on: { $lt: today } }] };
      for (const { id } of await ctx.api.object('erp_batch').find({ where, fields: ['id'], limit: 500 })) unusable.add(id);
    }
    return rows.filter((row) => !unusable.has(row.batch));
  },
}))].map(([place, [on_hand, waiting, held]]) => [place, { on_hand, waiting, held }]));
const usableIn = async (places, today) => new Map([...(await goodStockIn(places, today))].map(([place, { on_hand, waiting, held }]) => [place, on_hand - waiting - held]));
const reservedPlaces = async (where = {}) => {
  const places = new Map();
  for (const object of Object.keys(HOLDERS))
    for (const { item, warehouse, sum } of await ctx.api.object(object).aggregate({
      where: { reserved_quantity: { $gt: 0 }, ...where },
      groupBy: ['item', 'warehouse', 'base_unit'],
      aggregations: [{ function: 'sum', field: 'reserved_quantity', alias: 'sum' }],
    })) places.set(placeOf({ item, warehouse }), { item, warehouse, reserved: whole(sum) + (places.get(placeOf({ item, warehouse }))?.reserved || 0) });
  return [...places.values()];
};
`;

export const RESERVED = `${SUMS_BY_PLACE}${IN_TURN}
const freeIn = async (places, today, releases) => {
  const usable = await usableIn(places, today);
  const reserved = await reservedIn(places);
  const free = new Map(places.map((place) => [placeOf(place), (usable.get(placeOf(place)) || 0) - (reserved.get(placeOf(place)) || 0)]));
  for (const release of releases) if (free.has(placeOf(release))) free.set(placeOf(release), free.get(placeOf(release)) + release.quantity);
  return free;
};
const holdingIn = async (places) => {
  const wanted = new Set(places.map(placeOf));
  const holding = [];
  for (const some of inChunks(places, 100))
    for (const [object, fields] of Object.entries(HOLDERS))
      for (let page; !page || page.length === 1000; ) {
        page = await ctx.api.object(object).find({
          where: {
            id: { $gt: page ? page[page.length - 1].id : '' }, item: { $in: some.map(({ item }) => item) }, warehouse: { $in: some.map(({ warehouse }) => warehouse) },
            reserved_quantity: { $gt: 0 },
          },
          fields: ['id', 'line_number', 'item', 'warehouse', 'reserved_quantity', ...fields], orderBy: [{ field: 'id', order: 'asc' }], limit: 1000,
        });
        holding.push(...page.filter((line) => wanted.has(placeOf(line))));
      }
  return holding;
};
/** The orders that hold a place, in the order of rule 43, without what the posting itself gives back by line. More than ten end with a sign. */
const holdersOf = async (place, given) => {
  const holding = (await holdingIn([place])).filter((line) => whole(line.reserved_quantity) > (given.get(line.id) || 0));
  const numbers = [...new Set((await inTurn(holding)).map(({ order_number }) => order_number))];
  return [...numbers.slice(0, 10), ...(numbers.length > 10 ? ['…'] : [])].join(', ');
};
const refuseReserved = async ({ today, rows, releases }) => {
  // Nothing of what was bought for an order is given back until it turns out below that the posting needs it, also when nothing is looked at.
  const most = new Map(releases.filter(({ if_needed }) => if_needed).map((release) => [release, release.quantity]));
  for (const release of most.keys()) release.quantity = 0;
  // A count and scrap say what is already so, and so does who puts goods aside: those stay where they are. What a line takes out of a hold nobody could use.
  const asked = rows.filter(({ reason, quantity }) => reason !== 'count' && reason !== 'scrap' && quantity !== 0)
    .map(({ quantity, waiting = 0, held = 0, ...row }) => ({ ...row, usable: whole(quantity) - whole(waiting) - whole(held) }));
  if (!asked.some(({ usable }) => usable < 0)) return;
  const batches = await byId('erp_batch', asked.map(({ batch }) => batch), ['expires_on', 'blocked_since']);
  const taken = new Map();
  for (const { item, warehouse, batch, usable } of asked) {
    const { expires_on, blocked_since } = (batch && batches.get(batch)) || {};
    if (blocked_since || (expires_on && String(expires_on).slice(0, 10) < today)) continue;
    const key = placeOf({ item, warehouse });
    if (!taken.has(key)) taken.set(key, { item, warehouse, asked: 0 });
    taken.get(key).asked -= usable;
  }
  const places = [...taken.values()].filter((place) => place.asked > 0);
  if (!places.length) return;
  const reserved = await reservedIn(places);
  const usable = await usableIn(places, today);
  const refused = [];
  for (const place of places) {
    const own = releases.filter((release) => placeOf(release) === placeOf(place));
    const left = usable.get(placeOf(place)) || 0;
    let held = reserved.get(placeOf(place)) || 0;
    let beyond = place.asked;
    for (const { quantity } of own.filter(({ if_needed }) => !if_needed)) [held, beyond] = [held - quantity, beyond - quantity];
    // Of what was bought for an order, only as much as makes one of the two come out.
    for (const release of own.filter(({ if_needed }) => if_needed)) {
      release.quantity = Math.max(0, Math.min(most.get(release), beyond, held - left));
      [held, beyond] = [held - release.quantity, beyond - release.quantity];
    }
    if (beyond > 0 && left < held) refused.push({ ...place, usable: left + place.asked, reserved: held });
  }
  if (!refused.length) return;
  const given = new Map();
  for (const { order_line, quantity } of releases) given.set(order_line, (given.get(order_line) || 0) + quantity);
  const names = await namesOf(refused);
  const found = [];
  for (const [i, place] of refused.entries()) {
    const { item, warehouse, decimals } = names[i];
    const [asked, usable, reserved] = [place.asked, place.usable, place.reserved].map((count) => inDecimals(count, decimals));
    found.push({ reason: 'item', params: { item, warehouse, asked, usable, reserved, orders: i < 5 ? await holdersOf(place, given) : '' } });
  }
  refuseAll('RESERVED_FOR_OTHERS', found);
};
`;
