import type { ActionContext } from '@objectstack/spec/ui';
import { callerMay, type Ctx } from '../context.js';
import { dayOf } from '../days.js';
import { pressedBy } from '../pressed.js';
import { inDecimals } from '../quantities.js';
import { compare } from '../records.js';
import { beyondStock } from './beyond-stock.js';
import { inTurn } from './in-turn.js';
import { namesOf } from './names.js';
import { holdingIn, placeOf } from './reserved.js';

/**
 * The buttons *Reserved beyond Stock*. The list of rule 42 of docs/stages/02/design.md: where more is reserved than can be used, and the orders that hold it, those that are served first
 * at the front: sales orders and work orders. It is worked out when the button is pressed. A person then decides whose reservation to release.
 */
const beyond = async (ctx: Ctx, where: Record<string, unknown>) => {
  const orders = new Map<string, Set<string>>();
  const places = await beyondStock(ctx, dayOf(ctx, new Date()), where);
  for (const line of await inTurn(ctx, await holdingIn(ctx, places))) orders.set(placeOf(line), (orders.get(placeOf(line)) || new Set<string>()).add(line.order_number));
  const names = await namesOf(ctx, places);
  const listed = places.map((place, i) => {
    const { item, warehouse, decimals } = names[i];
    return { item, warehouse, usable: inDecimals(place.usable, decimals), reserved: inDecimals(place.reserved, decimals), orders: [...(orders.get(placeOf(place)) || [])] };
  });
  return { beyond: listed.sort((a, b) => compare(a.item, b.item) || compare(a.warehouse, b.warehouse)) };
};

/** On the list *Reserved*: every item. */
export const reservedBeyondStock = async (_input: unknown, ctx: ActionContext<'erp_sales_order_line', unknown>) => {
  if (!ctx.user) throw { code: 'DOCUMENT_NOT_FOUND' };
  if (!callerMay(ctx, 'erp_see_free_stock')) throw { code: 'NOT_ALLOWED' };
  return beyond(ctx, {});
};

/** On an item: that one, in every warehouse. */
export const itemReservedBeyondStock = async (_input: unknown, ctx: ActionContext<'erp_item', unknown>) => {
  pressedBy(ctx, 'erp_see_free_stock');
  return beyond(ctx, { item: ctx.recordId });
};
