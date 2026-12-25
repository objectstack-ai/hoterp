import type { Ctx } from '../context.js';
import { freeIn, placeOf, reservedIn, sumsByPlace, usableIn, type Place } from '../stock/reserved.js';

/**
 * What is there for the materials of work orders and what is short: *Words used here* in docs/stages/04/design.md. For the actions
 * that say it: Release, Check Materials and Short Materials.
 *
 * Quantities are whole numbers here (src/logic/quantities.ts). Nothing is held by it: beyond what is reserved, another order may count on the same stock.
 */

export interface Needed {
  item: string;
  warehouse: string | null;
  needed: number;
  own: number;
}

interface Somewhere {
  item: string;
  warehouse: string | null;
}
const hasPlace = <One extends Somewhere>(one: One): one is One & Place => Boolean(one.warehouse);

/** Gives each in its turn from what is left of its place, but no more than it asks. */
const inShares = <One extends Somewhere>(list: One[], left: Map<string, number>, asks: (one: One) => number) => list.map((one) => {
  const share = Math.max(0, Math.min(asks(one), left.get(placeOf(one as Place)) || 0));
  if (share) left.set(placeOf(one as Place), left.get(placeOf(one as Place))! - share);
  return share;
});

/**
 * The same list, each with what is there for it, at most what is needed, and with what is short. First that is what is reserved for it, `own`. Beyond that those of
 * one item and warehouse share what is free, in the order in which they are given. For one without a warehouse nothing is there.
 */
export const thereFor = async <Need extends Needed>(ctx: Ctx, needs: Need[], today: string): Promise<(Need & { there: number; short: number })[]> => {
  const more = inShares(needs, await freeIn(ctx, needs.filter(hasPlace), today, []), ({ needed, own }) => needed - own);
  return needs.map((need, i) => {
    const there = Math.min(need.needed, need.own) + more[i];
    return { ...need, there, short: need.needed - there };
  });
};

/** What of all of it in the same warehouse waits for inspection and is held, in the same order: docs/stages/06-quality/design.md, *Screens*. */
export const withSetAside = async <Need extends Somewhere>(ctx: Ctx, needs: Need[]): Promise<(Need & { waiting: number; held: number })[]> => {
  const sums = await sumsByPlace(ctx, 'erp_stock_balance', ['waiting', 'held'], 'unit', needs.filter(hasPlace), { on_hand: { $gt: 0 } });
  return needs.map((need) => {
    const [waiting, held] = sums.get(placeOf(need as Place)) || [0, 0];
    return { ...need, waiting, held };
  });
};

/**
 * Of what is short, how much is in the stock all the same, because it is reserved for others. It takes all that `thereFor` answers, in the same order: what
 * is reserved for one of them is not reserved for others.
 */
export const shareReserved = async <Short extends Needed & { short: number }>(ctx: Ctx, shares: Short[], today: string): Promise<(Short & { reserved: number })[]> => {
  const places = shares.filter(hasPlace).filter(({ short }) => short);
  const [usable, reserved] = [await usableIn(ctx, places, today), await reservedIn(ctx, places)];
  const kept = new Map([...reserved].map(([place, count]) => [place, Math.min(count, usable.get(place) || 0)]));
  for (const { own, ...one } of shares.filter(hasPlace)) if (kept.has(placeOf(one))) kept.set(placeOf(one), kept.get(placeOf(one))! - own);
  const parts = inShares(shares, kept, ({ short }) => short);
  return shares.map((share, i) => ({ ...share, reserved: parts[i] }));
};
