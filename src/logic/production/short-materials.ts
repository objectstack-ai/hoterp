import type { ActionContext } from '@objectstack/spec/ui';
import { callerMay } from '../context.js';
import { dayOf } from '../days.js';
import { pressedBy } from '../pressed.js';
import { inDecimals, whole } from '../quantities.js';
import { byId, inChunks } from '../records.js';
import { namesOf } from '../stock/names.js';
import { placeOf, type Place } from '../stock/reserved.js';
import { thereFor, withSetAside } from './what-is-there.js';

/**
 * What is still needed, what is there for it and what is short (docs/stages/04/design.md, *Words used here* and *Screens*). Both lists are worked out when the
 * button is pressed and shown as a table (`resultDialog`), because no page can work out a list in 19.0.0. They write and hold nothing: when goods move in the
 * same instant, two columns can be a moment apart.
 */

/** *Check Materials* on a work order. */
export const checkMaterials = async (_input: unknown, ctx: ActionContext<'erp_work_order', unknown>) => {
  pressedBy(ctx, 'erp_see_short_materials');
  const order = await ctx.api.object('erp_work_order').findOne({ where: { id: ctx.recordId } });
  if (!order) throw { code: 'DOCUMENT_NOT_FOUND' };
  const materials = await ctx.api.object('erp_work_order_material').find({ where: { work_order: order.id }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 500 });
  // Nothing is needed yet for an order that was never released: it is asked what it would need.
  const needs = materials.map((material) => ({
    item: material.item, warehouse: material.warehouse || order.material_warehouse || null,
    needed: whole((order.first_released_at ? material.still_needed_quantity : material.planned_quantity) || 0), own: whole(material.reserved_quantity || 0),
  }));
  const items = await byId(ctx, 'erp_item', needs.map(({ item }) => item), ['code', 'decimals']);
  const warehouses = await byId(ctx, 'erp_warehouse', needs.map(({ warehouse }) => warehouse), ['code']);
  return {
    materials: (await withSetAside(ctx, await thereFor(ctx, needs, dayOf(ctx, new Date())))).map(({ item, warehouse, ...counts }) => {
      const { code, decimals } = items.get(item)!;
      const [needed, there, short, waiting, held] = [counts.needed, counts.there, counts.short, counts.waiting, counts.held].map((count) => inDecimals(count, Number(decimals)));
      return { item: code, needed, there, short, waiting, held, warehouse: warehouse ? warehouses.get(warehouse)!.code : '' };
    }),
  };
};

const inOrder = (one: string, other: string) => (one < other ? -1 : one > other ? 1 : 0);
type Head = { due_on?: string | null; order_number: string | null };
/** The earliest due date first, and an order without one last. */
const byDate = (one: Head, other: Head) =>
  inOrder(one.due_on ? String(one.due_on) : '~', other.due_on ? String(other.due_on) : '~') || inOrder(one.order_number!, other.order_number!);

/** Over all released orders, by item and warehouse: only what is short, with the orders that need it. */
export const shortMaterials = async (_input: unknown, ctx: ActionContext<'erp_work_order', unknown>) => {
  if (!ctx.user) throw { code: 'DOCUMENT_NOT_FOUND' };
  if (!callerMay(ctx, 'erp_see_short_materials')) throw { code: 'NOT_ALLOWED' };
  const organization_id = ctx.user.organizationId ?? ctx.session?.organizationId;
  const open = { still_needed_quantity: { $gt: 0 }, work_order: { status: 'released' as const, ...(organization_id ? { organization_id } : {}) } };
  const sums = await ctx.api.object('erp_work_order_material').aggregate({
    where: open, groupBy: ['item', 'warehouse', 'base_unit'], // the platform adds no quantities without the unit
    aggregations: [{ function: 'sum', field: 'still_needed_quantity', alias: 'sum' }, { function: 'sum', field: 'reserved_quantity', alias: 'reserved' }],
  });
  const needs = sums.map(({ item, warehouse, sum, reserved }) => ({ item, warehouse, needed: whole(sum), own: whole(reserved || 0) }));
  const shorts = await withSetAside(ctx, (await thereFor(ctx, needs, dayOf(ctx, new Date()))).filter(({ short }) => short));
  const orders = new Map<string, Set<string>>();
  for (const some of inChunks(shorts, 100)) {
    for (let last = ''; ;) {
      const materials = await ctx.api.object('erp_work_order_material').find({
        where: { ...open, id: { $gt: last }, item: { $in: some.map(({ item }) => item) }, warehouse: { $in: some.map(({ warehouse }) => warehouse) } },
        fields: ['id', 'item', 'warehouse', 'work_order'], orderBy: [{ field: 'id', order: 'asc' }], limit: 1000,
      });
      for (const material of materials) orders.set(placeOf(material as Place), (orders.get(placeOf(material as Place)) || new Set<string>()).add(material.work_order));
      if (materials.length < 1000) break;
      last = materials[materials.length - 1].id;
    }
  }
  const heads = await byId(ctx, 'erp_work_order', [...new Set([...orders.values()].flatMap((ids) => [...ids]))], ['order_number', 'due_on']);
  const names = await namesOf(ctx, shorts);
  return {
    materials: shorts.map((place, i) => {
      const { item, warehouse, decimals } = names[i];
      const [needed, there, short, waiting, held] = [place.needed, place.there, place.short, place.waiting, place.held].map((count) => inDecimals(count, decimals));
      const numbers = [...(orders.get(placeOf(place)) || [])].map((id) => heads.get(id)!).sort(byDate).map(({ order_number }) => order_number);
      return { item, needed, there, short, waiting, held, warehouse, orders: [...numbers.slice(0, 5), ...(numbers.length > 5 ? ['…'] : [])] };
    }).sort((one, other) => inOrder(one.item, other.item) || inOrder(one.warehouse, other.warehouse)),
  };
};
