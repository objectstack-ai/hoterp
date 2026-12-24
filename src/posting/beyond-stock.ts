import type { Place } from './reserved.js';

/**
 * *Reserved Beyond Stock*: rule 42 of docs/stages/02/design.md. The list is worked out when somebody asks, and never stored. The source text goes behind
 * `SUMS_BY_PLACE`, in front of the two buttons and in the hourly check. ⛔ Never copy it by hand.
 */
export interface BeyondStock {
  /**
   * The places where more is reserved than can be used, as whole numbers. `where` narrows the lines that are looked at. `known` is what can be used in some
   * places, by `item|warehouse`, for a body that has read it already.
   */
  beyondStock(today: string, where?: Record<string, unknown>, known?: Map<string, number>): Promise<(Place & { usable: number; reserved: number })[]>;
}

export const BEYOND_STOCK = `
const beyondStock = async (today, where = {}, known = new Map()) => {
  const places = await reservedPlaces(where);
  const read = await usableIn(places.filter((place) => !known.has(placeOf(place))), today);
  const usableAt = (place) => known.get(placeOf(place)) ?? read.get(placeOf(place)) ?? 0;
  // A delivery or a receipt posted between the two reads makes a place look like this that is not. So these few are read once more.
  const found = places.filter((place) => place.reserved > usableAt(place));
  const [reserved, usable] = [await reservedIn(found), await usableIn(found, today)];
  return found
    .map(({ item, warehouse }) => ({ item, warehouse, usable: usable.get(item + '|' + warehouse) || 0, reserved: reserved.get(item + '|' + warehouse) || 0 }))
    .filter((place) => place.reserved > place.usable);
};
`;
