import type { Lock, PostingRoutine } from './posting.js';
import type { OrderLine } from './orders.js';
import type { Place, Reserved } from './reserved.js';

/**
 * Reserving and releasing: rules 41, 43 and 45 of docs/stages/02/design.md, and rule 124 of docs/stages/04/design.md, which has the same for the materials of a
 * work order: what is still needed of a material is what is open on a line. The source text goes behind the posting routine, in front of Confirm, Reserve,
 * Release, the job of rule 43 and the same buttons of a work order. ⛔ Never copy it by hand.
 *
 * ```ts
 * await createMissingBalances([], placesOf(lines));          // before the transaction
 * await ctx.api.transaction(async () => {
 *   …                                                        // 1. and 2. the order, and its lines read again
 *   await lockStock(placesOf(lines), today);                 // 3. nobody else reserves or takes out there until this ends
 *   for (const { line, reserved } of await shareFree(lines, today))
 *     await Line.update({ id: line.id, reserved_quantity: fromWhole(reserved) });
 * }, { require: true });
 * ```
 */
export interface Reserving {
  /** How much a line or a material still waits for, as a whole number. */
  waitsFor(line: Waiting): number;
  /**
   * The places that a body locks before it reserves for these lines: the item and warehouse of each line that still waits for stock. A line of a
   * service has no warehouse and waits for nothing. For {@link PostingRoutine.lockStock}.
   */
  placesOf(lines: Waiting[]): Lock[];
  /**
   * Rule 41: takes for each line, in the order given, what is open and not yet reserved, as far as stock is free, and nothing where free is zero or
   * below. The places are locked. Answers the lines that get more, with their new reservation as a whole number. It writes nothing.
   *
   * `given` is what the body gives back of reservations and has not written yet, as whole numbers. {@link Reserved.reservedIn} still counts it, so
   * it is added to what is free. Confirm needs it: it cuts and reserves in one write of each line (rule 31).
   */
  shareFree<Line extends Waiting>(lines: Line[], today: string, given?: (Place & { quantity: number })[]): Promise<{ line: Line; reserved: number }[]>;
}
/** A line of a sales order, or a material of a work order. */
export type Waiting = Pick<OrderLine, 'item' | 'warehouse' | 'base_unit' | 'reserved_quantity'> & ({ open_quantity: number } | { still_needed_quantity: number });

export const RESERVING = `
const waitsFor = (line) => (line.warehouse ? Math.max(0, whole(line.still_needed_quantity ?? line.open_quantity ?? 0) - whole(line.reserved_quantity || 0)) : 0);
const placesOf = (lines) => lines.filter((line) => waitsFor(line) > 0).map(({ item, warehouse, base_unit }) => ({ item, warehouse, unit: base_unit }));
const shareFree = async (lines, today, given = []) => {
  const places = placesOf(lines);
  const [usable, reserved] = [await usableIn(places, today), await reservedIn(places)];
  const free = new Map(places.map((place) => [placeOf(place), (usable.get(placeOf(place)) || 0) - (reserved.get(placeOf(place)) || 0)]));
  for (const back of given) if (free.has(placeOf(back))) free.set(placeOf(back), free.get(placeOf(back)) + back.quantity);
  const shared = [];
  for (const line of lines) {
    const more = Math.min(waitsFor(line), free.get(placeOf(line)) || 0);
    if (more <= 0) continue;
    free.set(placeOf(line), free.get(placeOf(line)) - more);
    shared.push({ line, reserved: whole(line.reserved_quantity || 0) + more });
  }
  return shared;
};
`;
