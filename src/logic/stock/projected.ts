import type { Ctx } from '../context.js';
import { whole } from '../quantities.js';
import { goodStockIn, placeOf, sumByPlace, type Place } from './reserved.js';

/**
 * Rule 48 of docs/stages/02/design.md, rule 127 of docs/stages/04/design.md and rule 218 of docs/stages/06-quality/design.md: how much of an item there will be in a warehouse once every order
 * has moved and every work order is done, and whether that is low.
 *
 * **One function answers what is projected**, for the hourly check, for *Order* and for what else shows it. Quantities are whole numbers, see `quantities.ts`.
 *
 * What is open is read from the lines, where every action keeps it: it is zero on an order that is closed, cancelled or was never confirmed. The same
 * for a request: something is open on it only while it is submitted. A request line without an item or a warehouse counts nowhere. A work order has nothing open, and
 * its materials need nothing, unless it is a live one.
 *
 * What waits for inspection is expected to pass, so it counts. What is held does not.
 *
 * It holds nothing, so an order can move between two of its reads. What is requested is read first, then what is ordered and made, then the stock, then what is going: a
 * receipt, a report or a delivery posted meanwhile, or an order that is confirmed for a request, then counts twice and is never missed. ⛔ Keep that order. The
 * other way round something would look low that is not, and be ordered; this way it looks low a moment later. For the same reason *Order* reads the drafts before all of this. One that is reversed in such a
 * moment is missed, and too much is suggested. That is accepted: it is rarer, and a buyer reads the draft.
 */

/**
 * By `item|warehouse`. `making` is what is open on work orders. `today` is the day it is where the company is. Nothing counts of a batch that has expired by then or is
 * blocked, neither what waits nor what is `held` of it.
 */
export const projectedIn = async (ctx: Ctx, places: Place[], today: string): Promise<Map<string, { usable: number; held: number; projected: number; making: number }>> => {
  const open = (object: 'erp_purchase_request_line' | 'erp_purchase_order_line' | 'erp_sales_order_line') => sumByPlace(ctx, object, 'open_quantity', 'base_unit', places, { open_quantity: { $gt: 0 } });
  const requested = await open('erp_purchase_request_line');
  const coming = await open('erp_purchase_order_line');
  const making = await sumByPlace(ctx, 'erp_work_order', 'open_quantity', 'base_unit', places, { open_quantity: { $gt: 0 } }, { place: ['product', 'product_warehouse'] });
  const stock = await goodStockIn(ctx, places, today);
  const going = await open('erp_sales_order_line');
  const needed = await sumByPlace(ctx, 'erp_work_order_material', 'still_needed_quantity', 'base_unit', places, { still_needed_quantity: { $gt: 0 } });
  const of = (sums: Map<string, number>, place: Place) => sums.get(placeOf(place)) ?? 0;
  return new Map(places.map((place) => {
    const { on_hand, waiting, held } = stock.get(placeOf(place)) ?? { on_hand: 0, waiting: 0, held: 0 };
    const coming_in = of(requested, place) + of(coming, place) + of(making, place);
    return [placeOf(place), { usable: on_hand - waiting - held, held, making: of(making, place), projected: on_hand - held + coming_in - of(going, place) - of(needed, place) }];
  }));
};

/** Whether a level is low, and what is suggested then: up to the target. Null when it is not low. Not for an inactive item or warehouse: that is never low. */
export const suggestedBy = ({ minimum, target }: { minimum: number; target: number }, projected: number): number | null => (projected < whole(minimum) ? whole(target) - projected : null);
