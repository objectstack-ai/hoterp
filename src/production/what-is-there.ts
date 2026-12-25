/**
 * What is there for the materials of work orders and what is short: *Words used here* in docs/stages/04/design.md. The source text goes behind the posting
 * routine, in front of the actions that say it: Release, Check Materials and Short Materials. ⛔ Never copy it by hand.
 *
 * Quantities are whole numbers here (src/posting/quantities.ts). Nothing is held by it: beyond what is reserved, another order may count on the same stock.
 */
export interface WhatIsThere {
  /**
   * The same list, each with what is there for it, at most what is needed, and with what is short. First that is what is reserved for it, `own`. Beyond that those of
   * one item and warehouse share what is free, in the order in which they are given. For one without a warehouse nothing is there.
   */
  thereFor<Need extends Needed>(needs: Need[], today: string): Promise<(Need & { there: number; short: number })[]>;
  /** What of all of it in the same warehouse waits for inspection and is held, in the same order: docs/stages/06-quality/design.md, *Screens*. */
  withSetAside<Need extends { item: string; warehouse: string | null }>(needs: Need[]): Promise<(Need & { waiting: number; held: number })[]>;
  /**
   * Of what is short, how much is in the stock all the same, because it is reserved for others. It takes all that `thereFor` answers, in the same order: what
   * is reserved for one of them is not reserved for others.
   */
  shareReserved<Short extends Needed & { short: number }>(shares: Short[], today: string): Promise<(Short & { reserved: number })[]>;
}
interface Needed {
  item: string;
  warehouse: string | null;
  needed: number;
  own: number;
}

export const WHAT_IS_THERE = `
/** Gives each in its turn from what is left of its place, but no more than it asks. */
const inShares = (list, left, asks) => list.map((one) => {
  const share = Math.max(0, Math.min(asks(one), left.get(placeOf(one)) || 0));
  if (share) left.set(placeOf(one), left.get(placeOf(one)) - share);
  return share;
});
const thereFor = async (needs, today) => {
  const more = inShares(needs, await freeIn(needs.filter(({ warehouse }) => warehouse), today, []), ({ needed, own }) => needed - own);
  return needs.map((need, i) => {
    const there = Math.min(need.needed, need.own) + more[i];
    return { ...need, there, short: need.needed - there };
  });
};
const withSetAside = async (needs) => {
  const sums = await sumsByPlace('erp_stock_balance', ['waiting', 'held'], 'unit', needs.filter(({ warehouse }) => warehouse), { on_hand: { $gt: 0 } });
  return needs.map((need) => {
    const [waiting, held] = sums.get(placeOf(need)) || [0, 0];
    return { ...need, waiting, held };
  });
};
const shareReserved = async (shares, today) => {
  const places = shares.filter(({ warehouse, short }) => warehouse && short);
  const [usable, reserved] = [await usableIn(places, today), await reservedIn(places)];
  const kept = new Map([...reserved].map(([place, count]) => [place, Math.min(count, usable.get(place) || 0)]));
  for (const { own, ...one } of shares) if (kept.has(placeOf(one))) kept.set(placeOf(one), kept.get(placeOf(one)) - own);
  const parts = inShares(shares, kept, ({ short }) => short);
  return shares.map((share, i) => ({ ...share, reserved: parts[i] }));
};
`;
