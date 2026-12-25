import type { Ctx } from '../context.js';
import { placeOf, reservedIn, reservedPlaces, usableIn, type Place } from './reserved.js';

/**
 * *Reserved Beyond Stock*: rule 42 of docs/stages/02/design.md. The list is worked out when somebody asks, and never stored. For the two buttons
 * and the hourly check.
 */

/**
 * The places where more is reserved than can be used, as whole numbers. `where` narrows the lines that are looked at. `known` is what can be used in some
 * places, by `item|warehouse`, for a body that has read it already.
 */
export const beyondStock = async (ctx: Ctx, today: string, where: Record<string, unknown> = {}, known: Map<string, number> = new Map()): Promise<(Place & { usable: number; reserved: number })[]> => {
  const places = await reservedPlaces(ctx, where);
  const read = await usableIn(ctx, places.filter((place) => !known.has(placeOf(place))), today);
  const usableAt = (place: Place) => known.get(placeOf(place)) ?? read.get(placeOf(place)) ?? 0;
  // A delivery or a receipt posted between the two reads makes a place look like this that is not. So these few are read once more.
  const found = places.filter((place) => place.reserved > usableAt(place));
  const [reserved, usable] = [await reservedIn(ctx, found), await usableIn(ctx, found, today)];
  return found
    .map(({ item, warehouse }) => ({ item, warehouse, usable: usable.get(placeOf({ item, warehouse })) || 0, reserved: reserved.get(placeOf({ item, warehouse })) || 0 }))
    .filter((place) => place.reserved > place.usable);
};
