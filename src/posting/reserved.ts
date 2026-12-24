/**
 * How much of an item is reserved in a warehouse, how much can be used there, and rule 42 of docs/stages/02/design.md, which compares the
 * two. The source text is part of the posting routine, so every body that posts has it. ⛔ Never copy it by hand.
 *
 * **One text answers how much is reserved.** Every rule, list and later stage takes the sum from here: stage 4 adds material reserved for
 * a work order in this one place.
 *
 * Read both after the lock rows are written (*Order of writes*, step 4). Quantities are whole numbers, see `quantities.ts`.
 */
export interface Reserved {
  /** Sums of what is reserved, by `item|warehouse`. A place of which nothing is reserved is not in the Map. */
  reservedIn(places: Place[]): Promise<Map<string, number>>;
  /** Sums of what is on hand over all batches that have not expired today, by `item|warehouse`. */
  usableIn(places: Place[], today: string): Promise<Map<string, number>>;
  /**
   * What a posting may still take out of each of these places without going below what is reserved for others, by `item|warehouse`: what can be used there,
   * less what is reserved, and more by what the posting releases of its own. Below zero where more is reserved than there is.
   */
  freeIn(places: Place[], today: string, releases: Release[]): Promise<Map<string, number>>;
  /**
   * Rule 42, step 4 of the posting routine: refuses with RESERVED_FOR_OTHERS when a posting has taken more out of a place than it releases
   * there and leaves less than is reserved. `written` are the balances after the posting, with `item`, `warehouse` and `change`.
   */
  refuseReserved(posting: { today: string; rows: { reason: string }[]; written: object[]; releases: Release[] }): Promise<void>;
}

export interface Place {
  item: string;
  warehouse: string;
}

/** What a posting gives back of its own reservations: rule 44, and rule 42 for a return to a supplier. */
export interface Release extends Place {
  /** The sales order line, and how much of its reservation, as a whole number. */
  order_line: string;
  quantity: number;
}

/** ⚠ Until card 6 writes rule 42, `refuseReserved` lets everything pass. */
export const RESERVED = `
const placeOf = (row) => row.item + '|' + row.warehouse;
const sumByPlace = async (object, field, unit, places, where) => {
  const wanted = new Set(places.map(placeOf));
  const sums = new Map();
  const oneOf = (values) => ({ $in: [...new Set(values)] });
  for (const some of inChunks([...new Map(places.map((place) => [placeOf(place), place])).values()], 100)) {
    const rows = await ctx.api.object(object).aggregate({
      where: { item: oneOf(some.map(({ item }) => item)), warehouse: oneOf(some.map(({ warehouse }) => warehouse)), ...where },
      groupBy: ['item', 'warehouse', unit], // one unit for each item; the platform adds no quantities without it
      aggregations: [{ function: 'sum', field, alias: 'sum' }],
    });
    for (const row of rows) if (wanted.has(placeOf(row))) sums.set(placeOf(row), whole(row.sum));
  }
  return sums;
};
const reservedIn = (places) => sumByPlace('erp_sales_order_line', 'reserved_quantity', 'base_unit', places, { reserved_quantity: { $gt: 0 } });
const usableIn = (places, today) => sumByPlace('erp_stock_balance', 'on_hand', 'unit', places, {
  on_hand: { $gt: 0 }, $or: [{ batch: null }, { batch: { expires_on: null } }, { batch: { expires_on: { $gte: today } } }],
});
const freeIn = async (places, today, releases) => {
  const usable = await usableIn(places, today);
  const reserved = await reservedIn(places);
  const free = new Map(places.map((place) => [placeOf(place), (usable.get(placeOf(place)) || 0) - (reserved.get(placeOf(place)) || 0)]));
  for (const release of releases) if (free.has(placeOf(release))) free.set(placeOf(release), free.get(placeOf(release)) + release.quantity);
  return free;
};
const refuseReserved = async ({ today, rows, written, releases }) => {};
`;
