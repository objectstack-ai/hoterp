import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx } from '../context.js';
import { dayText } from '../days.js';
import { NOT_MOVED_WITHIN } from '../only-moved.js';
import { newMap, writeAll } from './reading.js';
import { firstBack, firstGone } from './waiting.js';

type ItemCost = AppRecord<'erp_item_cost'>;
export const SAYS_ITS_VERSION = ['item', 'cost_missing', 'missing_since', 'orders_counted', 'returns_counted', 'last_value', 'last_quantity', 'last_tells_cost'] as const;

/** Of these items, those that an earlier version valued in another way: each with the first day that this one works out differently. */
export const fromEarlierVersions = async (ctx: Ctx, costs: ItemCost[]) => {
  const old = await notListed(ctx, costs);
  for (const [item, day] of await cameBackBefore(ctx, costs)) if (!(old.get(item)! <= day)) old.set(item, day);
  return old;
};

/** Of these items, those of which goods have no cost and the first of them is not listed. By the item: the day on which it came in. */
const notListed = async (ctx: Ctx, costs: ItemCost[]) => {
  const missing = costs.filter((cost) => cost.cost_missing && cost.missing_since);
  if (!missing.length) return newMap<string, string>();
  const rows = await ctx.api.object('erp_goods_without_cost').aggregate({ where: { item: { $in: missing.map(({ item }) => item) } }, groupBy: ['item'], aggregations: [{ function: 'min', field: 'ledger_date', alias: 'first' }] });
  const first = new Map(rows.map((row) => [row.item, dayText(row.first)]));
  return new Map(missing.map((cost) => [cost.item, dayText(cost.missing_since)] as const).filter(([item, since]) => !(first.has(item) && first.get(item)! <= since)));
};

/**
 * Of these items, those that were valued by a version that did not know what comes back from work orders, or at what goods go back, and of which some did. By the item: the first day that this changes. The others are in
 * order as they are, and nobody asks again.
 */
const cameBackBefore = async (ctx: Ctx, costs: ItemCost[]) => [
  ...(await toldBefore(ctx, costs)), ...(await valuedWithout(ctx, costs, 'orders_counted', (items) => firstBack(ctx, { item: { $in: items } }))), ...(await valuedWithout(ctx, costs, 'returns_counted', (items) => firstGone(ctx, items))),
];
/** Rule 78: of these items, those of which nobody knows yet whether a last known cost of nothing tells a cost. They are worked out once more from their first day. */
const toldBefore = async (ctx: Ctx, costs: ItemCost[]) => {
  const old = costs.filter((cost) => cost.last_tells_cost == null);
  if (!old.length) return [];
  const nothing = old.filter(({ last_value, last_quantity }) => Number(last_quantity) > 0 && Number(last_value) === 0).map(({ item }) => item);
  const rows = nothing.length ? await ctx.api.object('erp_stock_ledger').aggregate({ where: { item: { $in: nothing }, ...NOT_MOVED_WITHIN }, groupBy: ['item'], aggregations: [{ function: 'min', field: 'ledger_date', alias: 'first' }] }) : [];
  const first = new Map(rows.map((row) => [row.item, dayText(row.first)]));
  await writeAll(ctx, 'erp_item_cost', old.filter(({ item }) => !first.has(item)), { last_tells_cost: true }, { last_tells_cost: null });
  return [...first];
};
const valuedWithout = async (ctx: Ctx, costs: ItemCost[], counted: 'orders_counted' | 'returns_counted', firstDays: (items: string[]) => Promise<Map<string, string>>) => {
  const old = costs.filter((cost) => !cost[counted]);
  if (!old.length) return [];
  const first = await firstDays(old.map(({ item }) => item));
  await writeAll(ctx, 'erp_item_cost', old.filter(({ item }) => !first.has(item)), { [counted]: true });
  return [...first];
};
