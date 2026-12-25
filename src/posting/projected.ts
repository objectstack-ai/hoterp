import type { Place } from './reserved.js';

/**
 * Rule 48 of docs/stages/02/design.md, with rule 218 of docs/stages/06-quality/design.md: how much of an item there will be in a warehouse once every order has moved, and whether that is low. The
 * source text goes behind `QUANTITIES` and `SUMS_BY_PLACE`, and needs `inChunks`. ⛔ Never copy it by hand.
 *
 * **One text answers what is projected**, for the hourly check, for *Order* and for what else shows it. Quantities are whole numbers, see `quantities.ts`.
 *
 * What is open is read from the lines, where every action keeps it: it is zero on an order that is closed, cancelled or was never confirmed. The same
 * for a request: something is open on it only while it is submitted. A request line without an item or a warehouse counts nowhere.
 *
 * What waits for inspection is expected to pass, so it counts. What is held does not.
 *
 * It holds nothing, so an order can move between two of its reads. What is requested is read first, then what is ordered, then the stock, then what is going: a
 * receipt or a delivery posted meanwhile, or an order that is confirmed for a request, then counts twice and is never missed. ⛔ Keep that order. The
 * other way round something would look low that is not, and be ordered; this way it looks low a moment later. For the same reason *Order* reads the drafts before all of this. One that is reversed in such a
 * moment is missed, and too much is suggested. That is accepted: it is rarer, and a buyer reads the draft.
 */
export interface ProjectedText {
  /** By `item|warehouse`. `today` is the day it is where the company is. Nothing counts of a batch that has expired by then or is blocked, neither what waits nor what is `held` of it. */
  projectedIn(places: Place[], today: string): Promise<Map<string, { usable: number; held: number; projected: number }>>;
  /** Whether a level is low, and what is suggested then: up to the target. Null when it is not low. Not for an inactive item or warehouse: that is never low. */
  suggestedBy(level: { minimum: number; target: number }, projected: number): number | null;
}

export const PROJECTED = `
const projectedIn = async (places, today) => {
  const open = (object) => sumByPlace(object, 'open_quantity', 'base_unit', places, { open_quantity: { $gt: 0 } });
  const requested = await open('erp_purchase_request_line');
  const coming = await open('erp_purchase_order_line');
  const stock = await goodStockIn(places, today);
  const going = await open('erp_sales_order_line');
  const of = (sums, place) => sums.get(placeOf(place)) ?? 0;
  return new Map(places.map((place) => {
    const { on_hand, waiting, held } = stock.get(placeOf(place)) ?? { on_hand: 0, waiting: 0, held: 0 };
    return [placeOf(place), { usable: on_hand - waiting - held, held, projected: on_hand - held + of(requested, place) + of(coming, place) - of(going, place) }];
  }));
};
const suggestedBy = ({ minimum, target }, projected) => (projected < whole(minimum) ? whole(target) - projected : null);
`;
