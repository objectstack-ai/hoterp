import type { ActionContext } from '@objectstack/spec/ui';
import { dayOf } from '../days.js';
import { pressedBy } from '../pressed.js';
import { fromWhole } from '../quantities.js';
import { projectedIn } from './projected.js';
import { placeOf, reservedIn, sumByPlace, sumsByPlace } from './reserved.js';

/**
 * The button *Stock by Warehouse* of an item. How much of an item is on hand, waiting, held, usable, reserved, free, on order and projected in each warehouse (docs/stages/02/design.md, *Words used here* and rule 48), how
 * much of what is reserved is for work orders, and what is being made (docs/stages/04/design.md, rules 124 and 127).
 * It is worked out when the button is pressed and shown as a table, because no page can work out a list in 19.0.0 (docs/stages/02/trials.md).
 *
 * An active warehouse is listed also when it has nothing, so that nobody wonders whether it was looked at; an inactive one only when it still has something.
 * It writes and holds nothing: when goods move in the same instant, two columns can be a moment apart.
 */
export const stockByWarehouse = async (_input: unknown, ctx: ActionContext<'erp_item', unknown>) => {
  pressedBy(ctx, 'erp_see_free_stock');
  const rows: Record<string, string | number>[] = [];
  const item = await ctx.api.object('erp_item').findOne({ where: { id: ctx.recordId! } });
  if (!item) throw { code: 'DOCUMENT_NOT_FOUND' };
  if (item.kind === 'service') throw { code: 'SERVICE_NOT_IN_STOCK', params: { item: item.code } };
  // The body has the system's rights, so it keeps to the organization of the item by itself.
  const warehouses = (await ctx.api.object('erp_warehouse').find({ limit: 5000 })).filter(({ organization_id }) => organization_id === item.organization_id);
  const places = warehouses.map(({ id }) => ({ item: item.id, warehouse: id }));
  const reserved = await reservedIn(ctx, places);
  const forWorkOrders = await sumByPlace(ctx, 'erp_work_order_material', 'reserved_quantity', 'base_unit', places, { reserved_quantity: { $gt: 0 } });
  const onOrder = await sumByPlace(ctx, 'erp_purchase_order_line', 'open_quantity', 'base_unit', places, { open_quantity: { $gt: 0 } });
  const there = await sumsByPlace(ctx, 'erp_stock_balance', ['on_hand', 'waiting', 'held'], 'unit', places, { on_hand: { $gt: 0 } });
  const orders = await projectedIn(ctx, places, dayOf(ctx, new Date()));
  for (const { id, code, active } of warehouses.sort((a, b) => (a.code < b.code ? -1 : 1))) {
    const place = placeOf({ item: item.id, warehouse: id });
    const { usable, making, projected } = orders.get(place)!;
    const [on_hand, waiting, held] = there.get(place) ?? [0, 0, 0];
    const promised = reserved.get(place) ?? 0;
    const counts = {
      on_hand, waiting, held, usable, reserved: promised, for_work_orders: forWorkOrders.get(place) ?? 0, free: usable - promised, on_order: onOrder.get(place) ?? 0, being_made: making, projected,
    };
    if (active === false && !Object.values(counts).some(Boolean)) continue;
    rows.push({ warehouse: code, ...Object.fromEntries(Object.entries(counts).map(([name, count]) => [name, fromWhole(count)])) });
  }
  return { stock: rows };
};
