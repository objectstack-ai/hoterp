import type { Lock, PostingRoutine } from './posting.js';
import type { OrderLine } from './orders.js';
import type { Place, Reserved } from './reserved.js';

/**
 * Reserving and releasing: rules 41, 43 and 45 of docs/stages/02/design.md, and rule 124 of docs/stages/04/design.md, which has the same for the materials of a
 * work order: what is still needed of a material is what is open on a line. With them stands rule 266 of docs/stages/05/design.md: who waits for its day. The source text goes behind the posting routine, in front of Confirm, Reserve,
 * Release, the job of rule 43 and the same buttons of a work order. ⛔ Never copy it by hand.
 *
 * ```ts
 * await createMissingBalances([], placesOf(lines));          // before the transaction
 * await ctx.api.transaction(async () => {
 *   …                                                        // 1. and 2. the order, and its lines read again
 *   await lockStock(placesOf(lines), today);                 // 3. nobody else reserves or takes out there until this ends
 *   for (const { line, reserved } of await shareFree(lines, today))  // Confirm, Release and the job leave out those that wait for their day
 *     await Line.update({ id: line.id, reserved_quantity: fromWhole(reserved) });
 * }, { require: true });
 * ```
 */
export interface Reserving {
  /** Rule 266: *reserve at most n days ahead* of the settings, or null when stock is reserved for every order. */
  daysAhead(): Promise<number | null>;
  /** The day so many days after this one, or before it. */
  plusDays(day: string, days: number): string;
  /** The day of a line of a sales order in the plan (rule 254), or null. */
  dayOfLine(line: { promised_on: string | null; wanted_on: string | null }): string | null;
  /** That of all materials of a work order. `days` is the *days to get it* of its product. */
  dayOfWork(order: { start_on: string | null; due_on: string | null }, days: number | null | undefined): string | null;
  /** Whether something for this day waits for it: Confirm, Release and the job of rule 43 pass over it. Without a day nothing waits. */
  waitsForDay(day: string | null, today: string, ahead: number | null): boolean;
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
const daysAhead = async () => Number((await ctx.api.object('erp_settings').findOne({ where: { key: 'settings' }, fields: ['reserve_days_ahead'] }))?.reserve_days_ahead || 0) || null;
const plusDays = (day, days) => new Date(Date.parse(String(day).slice(0, 10)) + days * 86400000).toISOString().slice(0, 10);
const dayOfLine = ({ promised_on, wanted_on }) => promised_on || wanted_on || null;
const dayOfWork = ({ start_on, due_on }, days) => start_on || (due_on ? plusDays(due_on, -Number(days || 0)) : null);
const waitsForDay = (day, today, ahead) => Boolean(day && ahead) && String(day).slice(0, 10) > plusDays(today, ahead);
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
