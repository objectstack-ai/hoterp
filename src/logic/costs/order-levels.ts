import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx } from '../context.js';
import { inPages } from '../pages.js';
import type { Making } from './circles.js';
import { bothOn, madeAround } from './order-making.js';
import { inParts, moment, rowsBy, sortedBy } from './reading.js';

/** Which work orders the costing job works out, and in what order: rule 133 of docs/stages/04/design.md. */

/** How many orders one round takes. The job keeps them all in its memory. */
export const MOST_ORDERS = 20_000;
export type DueOrder = Pick<AppRecord<'erp_work_order'>, 'id' | 'product' | 'order_number' | 'organization_id' | 'first_released_at'> & {
  due: boolean;
  /** Whether it was released since its expected cost was worked out. */
  released: boolean;
};
const NAMED = ['product', 'order_number', 'organization_id'] as const;

/** Whether an order changed after the job looked at it: every posting for it, Release, Finish and Reopen write it. */
export const isOrderDue = (order: { updated_at?: unknown }, cost: { looked_at?: unknown } | undefined, before: number) => !(cost?.looked_at && moment(cost.looked_at) - before >= moment(order.updated_at));

/** Every order that was released once and is due. Answers whether there are more. */
export const dueOrders = async (ctx: Ctx, before: number, each: (order: DueOrder) => unknown) => {
  let found = 0;
  await inPages(ctx, 'erp_work_order', { revision: { $gt: 0 } }, [...NAMED, 'revision', 'first_released_at', 'updated_at'], async (orders) => {
    if (found >= MOST_ORDERS) return;
    const costs = new Map((await rowsBy(ctx, 'erp_work_order_cost', 'work_order', orders.map(({ id }) => id), ['work_order', 'looked_at', 'revision'])).map((cost) => [cost.work_order, cost]));
    for (const order of orders) {
      if (!isOrderDue(order, costs.get(order.id), before)) continue;
      found++;
      each({ id: order.id, product: order.product, order_number: order.order_number, organization_id: order.organization_id, first_released_at: order.first_released_at, due: true, released: costs.get(order.id)?.revision !== order.revision });
    }
  });
  return found >= MOST_ORDERS;
};
export const ordersById = async (ctx: Ctx, ids: string[]): Promise<DueOrder[]> => (await rowsBy(ctx, 'erp_work_order', 'id', ids, [...NAMED])).map((order) => ({ ...order, due: false, released: false }));
export const lookedAt = async (ctx: Ctx, orders: string[], looked_at: string) => {
  for (const some of inParts(orders, 200)) await ctx.api.object('erp_work_order_cost').update({ looked_at }, { multi: true, where: { work_order: { $in: some } } });
};

/** How many steps of making each of these items is from what is bought, as far as the job has seen its orders. Nothing for one that no order makes. */
export const levelsOf = async (ctx: Ctx, items: string[], levels: Map<string, number>) => {
  for (const some of inParts(items.filter((item) => !levels.has(item)), 200))
    for (const row of await ctx.api.object('erp_work_order_cost').aggregate({ where: { item: { $in: some } }, groupBy: ['item'], aggregations: [{ function: 'max', field: 'making_level', alias: 'level' }] }))
      levels.set(row.item, Number(row.level) || 1);
};

/**
 * The levels of what these orders make: one above the highest of their materials, and the same for all items that these orders make from each other, as in rework. An order whose materials got a higher level since is not asked
 * again: its product follows with its next order, and until then the job only does some of it twice.
 *
 * Answers, for the orders that need their expected cost and are in such a circle, in what order they get it: the one released first comes first (rule 130). And the items of those circles that they use, which are valued once
 * before, so that there is a cost to expect.
 */
export const readLevels = async (ctx: Ctx, orders: DueOrder[], levels: Map<string, number>) => {
  const from = new Map<string, Set<string>>(orders.map(({ product }) => [product, new Set()]));
  const of = new Map(orders.map((order) => [order.id, order]));
  const uses = new Map<string, Set<string>>();
  for (const some of inParts([...of.keys()], 1000))
    for (const { work_order, item } of await rowsBy(ctx, 'erp_work_order_material', 'work_order', some, ['work_order', 'item'])) {
      const { id, product, released } = of.get(work_order)!;
      from.get(product)!.add(item);
      // Only of what these orders make: what is bought is in no circle.
      if (released && from.has(item)) uses.set(id, (uses.get(id) ?? new Set()).add(item));
    }
  await levelsOf(ctx, [...new Set([...from].flatMap(([product, items]) => [product, ...items]))], levels);
  const circles = inCircles(from);
  const circle = new Map(circles.flatMap((items, i) => items.map((item) => [item, i] as const)));
  for (const items of circles) {
    let level = 1;
    for (const item of items) level = Math.max(level, levels.get(item) ?? 0, ...[...from.get(item)!].filter((one) => circle.get(one) !== circle.get(item)).map((one) => 1 + (levels.get(one) ?? 0)));
    for (const item of items) levels.set(item, level);
  }
  const round = [...uses].map(([id, items]) => ({ order: of.get(id)!, items: [...items].filter((item) => circle.get(item) === circle.get(of.get(id)!.product)) })).filter(({ items }) => items.length);
  return {
    first: new Set(round.flatMap(({ items }) => items)),
    round: sortedBy(round.map(({ order }) => order), ({ first_released_at }) => (first_released_at ? moment(first_released_at) : 0), ({ order_number }) => order_number ?? '').map(({ id }) => id),
  };
};

/** The items that can become each other, each circle after those that it is made from: the way of Tarjan. An item that is in no circle is one by itself. */
const inCircles = (from: Map<string, Set<string>>) => {
  const [seen, lowest] = [new Map<string, number>(), new Map<string, number>()];
  const [path, on] = [[] as string[], new Set<string>()];
  const circles: string[][] = [];
  const visit = (item: string) => {
    seen.set(item, seen.size);
    lowest.set(item, seen.get(item)!);
    path.push(item);
    on.add(item);
    for (const one of from.get(item)!) {
      if (!from.has(one)) continue;
      if (!seen.has(one)) visit(one);
      if (on.has(one)) lowest.set(item, Math.min(lowest.get(item)!, lowest.get(one)!));
    }
    if (lowest.get(item) !== seen.get(item)) return;
    const circle = path.splice(path.indexOf(item));
    for (const one of circle) on.delete(one);
    circles.push(circle);
  };
  for (const item of from.keys()) if (!seen.has(item)) visit(item);
  return circles;
};

/** When this order took items round on a day (rule 133): all items that were made on such a day and can be of that circle, and the first day. */
export const circleOf = async (ctx: Ctx, making: Making): Promise<{ items: string[]; day: string }> => {
  const days = bothOn(making);
  const none = { items: [], day: '' };
  if (!days.size) return none;
  const around = await madeAround(ctx, making.product, days);
  if (!around.some(({ used }) => used.some(({ item, day }) => item === making.product && days.has(day)))) return none;
  return { items: [...new Set(around.map(({ product }) => product))], day: [...days].sort()[0] };
};
