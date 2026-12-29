import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx } from '../context.js';
import { inPages } from '../pages.js';
import type { Making } from './circles.js';
import { bothOn, madeAround } from './order-making.js';
import { inParts, moment, rowsBy } from './reading.js';

/** Which work orders the costing job works out, and in what order: rule 133 of docs/stages/04/design.md. */

/** How many orders one round takes. The job keeps them all in its memory. */
export const MOST_ORDERS = 20_000;
export type DueOrder = Pick<AppRecord<'erp_work_order'>, 'id' | 'product' | 'order_number' | 'organization_id'> & {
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
  await inPages(ctx, 'erp_work_order', { revision: { $gt: 0 } }, [...NAMED, 'revision', 'updated_at'], async (orders) => {
    if (found >= MOST_ORDERS) return;
    const costs = new Map((await rowsBy(ctx, 'erp_work_order_cost', 'work_order', orders.map(({ id }) => id), ['work_order', 'looked_at', 'revision'])).map((cost) => [cost.work_order, cost]));
    for (const order of orders) {
      if (!isOrderDue(order, costs.get(order.id), before)) continue;
      found++;
      each({ id: order.id, product: order.product, order_number: order.order_number, organization_id: order.organization_id, due: true, released: costs.get(order.id)?.revision !== order.revision });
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
 * The levels of what these orders make, one above the highest of their materials. An order whose materials got a higher level since is not asked again: its product follows with its next order, and until then the job only does
 * some of it twice. In a circle there is no end to it, so it stops after some rounds.
 *
 * Answers the materials that are not below what is made of them, as in rework, of orders that need their expected cost: they are valued once before, so that there is a cost to expect.
 */
export const readLevels = async (ctx: Ctx, orders: DueOrder[], levels: Map<string, number>) => {
  const from = new Map<string, Set<string>>(orders.map(({ product }) => [product, new Set()]));
  const of = new Map(orders.map((order) => [order.id, order]));
  const expects = new Map<string, Set<string>>(orders.filter(({ released }) => released).map(({ product }) => [product, new Set()]));
  for (const some of inParts([...of.keys()], 1000))
    for (const { work_order, item } of await rowsBy(ctx, 'erp_work_order_material', 'work_order', some, ['work_order', 'item'])) {
      const { product, released } = of.get(work_order)!;
      if (item !== product) from.get(product)!.add(item);
      if (released) expects.get(product)!.add(item);
    }
  await levelsOf(ctx, [...new Set([...from].flatMap(([product, items]) => [product, ...items]))], levels);
  for (let round = 0, more = true; more && round < 30; round++) {
    more = false;
    for (const [product, items] of from) {
      let level = 1;
      for (const item of items) level = Math.max(level, 1 + (levels.get(item) ?? 0));
      if (level <= (levels.get(product) ?? 0)) continue;
      levels.set(product, level);
      more = true;
    }
  }
  return [...new Set([...expects].flatMap(([product, items]) => [...items].filter((item) => levels.get(item)! >= levels.get(product)!)))];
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
