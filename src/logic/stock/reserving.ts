import type { Ctx } from '../context.js';
import { dayText } from '../days.js';
import { whole } from '../quantities.js';
import type { Lock } from './posting.js';
import { placeOf, reservedIn, usableIn, type Place } from './reserved.js';

/**
 * Reserving and releasing: rules 41, 43 and 45 of docs/stages/02/design.md, and rule 124 of docs/stages/04/design.md, which has the same for the materials of a
 * work order: what is still needed of a material is what is open on a line. With them stands rule 266 of docs/stages/05/design.md: who waits for its day. For Confirm, Reserve,
 * Release, the job of rule 43 and the same buttons of a work order.
 *
 * ```ts
 * await createMissingBalances(ctx, [], placesOf(lines));          // before the transaction
 * await ctx.api.transaction(async () => {
 *   …                                                        // 1. and 2. the order, and its lines read again
 *   await lockStock(ctx, placesOf(lines), today);                 // 3. nobody else reserves or takes out there until this ends
 *   for (const { line, reserved } of await shareFree(ctx, lines, today))  // Confirm, Release and the job leave out those that wait for their day
 *     await Line.update({ id: line.id, reserved_quantity: fromWhole(reserved) });
 * }, { require: true });
 * ```
 */

/** A line of a sales order, or a material of a work order. */
export interface Reservable {
  item: string;
  warehouse: string | null;
  base_unit: string | null;
  reserved_quantity?: number | null;
  /** Of a line. */
  open_quantity?: number | null;
  promised_on?: string | null;
  wanted_on?: string | null;
  /** Of a material. */
  still_needed_quantity?: number | null;
}

/** Rule 266: *reserve at most n days ahead* of the settings, or null when stock is reserved for every order. */
export const daysAhead = async (ctx: Ctx) =>
  Number((await ctx.api.object('erp_settings').findOne({ where: { key: 'settings' }, fields: ['reserve_days_ahead'] }))?.reserve_days_ahead || 0) || null;
/** The day so many days after this one, or before it. */
export const plusDays = (day: string, days: number) => new Date(Date.parse(dayText(day)) + days * 86_400_000).toISOString().slice(0, 10);
/** The day of a line of a sales order in the plan (rule 254), or null. */
export const dayOfLine = ({ promised_on, wanted_on }: Reservable) => promised_on || wanted_on || null;
/** That of all materials of a work order. `days` is the *days to get it* of its product. */
export const dayOfWork = ({ start_on, due_on }: { id: string; start_on?: string | null; due_on?: string | null }, days: number | null | undefined) =>
  start_on || (due_on ? plusDays(due_on, -Number(days || 0)) : null);
/** Whether something for this day waits for it: Confirm, Release and the job of rule 43 pass over it. Without a day nothing waits. */
export const waitsForDay = (day: string | null, today: string, ahead: number | null) => Boolean(day && ahead) && dayText(day) > plusDays(today, ahead!);

/** How much a line or a material still waits for, as a whole number. */
export const waitsFor = (line: Reservable) =>
  (line.warehouse ? Math.max(0, whole(line.still_needed_quantity ?? line.open_quantity ?? 0) - whole(line.reserved_quantity || 0)) : 0);

/**
 * The places that a body locks before it reserves for these lines: the item and warehouse of each line that still waits for stock. A line of a
 * service has no warehouse and waits for nothing. For `lockStock`.
 */
export const placesOf = (lines: Reservable[]): Lock[] =>
  lines.filter((line) => waitsFor(line) > 0).map(({ item, warehouse, base_unit }) => ({ item, warehouse: warehouse!, unit: base_unit! }));

/**
 * Rule 41: takes for each line, in the order given, what is open and not yet reserved, as far as stock is free, and nothing where free is zero or
 * below. The places are locked. Answers the lines that get more, with their new reservation as a whole number. It writes nothing.
 *
 * `given` is what the body gives back of reservations and has not written yet, as whole numbers. `reservedIn` still counts it, so
 * it is added to what is free. Confirm needs it: it cuts and reserves in one write of each line (rule 31). With `atMost` no more than that is shared of a place, though more is free.
 */
export const shareFree = async <Line extends Reservable>(ctx: Ctx, lines: Line[], today: string, given: (Place & { quantity: number })[] = [], atMost?: Map<string, number>) => {
  const places = placesOf(lines);
  const [usable, reserved] = [await usableIn(ctx, places, today), await reservedIn(ctx, places)];
  const free = new Map(places.map((place) => [placeOf(place), (usable.get(placeOf(place)) || 0) - (reserved.get(placeOf(place)) || 0)]));
  for (const back of given) if (free.has(placeOf(back))) free.set(placeOf(back), free.get(placeOf(back))! + back.quantity);
  if (atMost) for (const [place, quantity] of free) free.set(place, Math.min(quantity, atMost.get(place) ?? 0));
  const shared: { line: Line; reserved: number }[] = [];
  for (const line of lines) {
    const place = placeOf({ item: line.item, warehouse: line.warehouse ?? '' });
    const more = Math.min(waitsFor(line), free.get(place) || 0);
    if (more <= 0) continue;
    free.set(place, free.get(place)! - more);
    shared.push({ line, reserved: whole(line.reserved_quantity || 0) + more });
  }
  return shared;
};
