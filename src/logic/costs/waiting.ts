import type { AppRecord } from '@objectstack/spec/data';
import { rowsOf, type Ctx } from '../context.js';
import { dayText } from '../days.js';
import type { Organization } from '../exchange-rates.js';
import { allOf } from '../records.js';
import { nameReturns } from './average.js';
import { moment, rowsBy } from './reading.js';

/** Which items the costing job has not caught up with: rules 80 and 88 of docs/stages/03/design.md. The job and *Close Accounts* ask here, so that accounts are never closed while the job still has something to do. */

const MINUTE = 60_000;
/** By how much what was posted before an item was valued counts as new, in milliseconds: a posting says when it was made, and can be seen only when it is done. */
export const STILL_NEW = 2 * MINUTE;
/** How often the job looks. */
const EVERY = 10 * MINUTE;

/** When something about each item was posted last: a movement, or what a price, a bill or an added cost changed. With `through`, only of what is dated through that day. What the job itself wrote does not count. */
export const lastPosted = async (ctx: Ctx, which: object, through?: string): Promise<Map<string, number>> => {
  const newest = new Map<string, number>();
  const about = async (object: 'erp_stock_ledger' | 'erp_value_ledger', where: object) => {
    const rows = await rowsOf(ctx, object).aggregate({ where: { ...which, ...where }, groupBy: ['item'], aggregations: [{ function: 'max', field: 'posted_at', alias: 'last' }] });
    for (const { item, last } of rows) newest.set(item, Math.max(newest.get(item) ?? 0, moment(last)));
  };
  const until = through && { $lte: through };
  await about('erp_stock_ledger', { ...(until && { ledger_date: until }) });
  await about('erp_value_ledger', { kind: { $nin: ['average', 'converted'] }, ...(until && { value_date: until }) });
  return newest;
};

/** When somebody entered or changed an exchange rate last. */
export const lastRate = async (ctx: Ctx) => {
  const [rate] = await ctx.api.object('sys_exchange_rate').find({ orderBy: [{ field: 'updated_at', order: 'desc' }], fields: ['id', 'updated_at'], limit: 1 });
  return rate ? moment(rate.updated_at) : 0;
};

/** By the item, the first day on which material came back from a work order. An item with such a day whose cost does not say *Work Orders Counted* was valued by a version that did not know of it, and is worked out once more. */
export const firstBack = async (ctx: Ctx, which: object, through?: string) => {
  const rows = await ctx.api.object('erp_stock_ledger').aggregate({
    where: { ...which, source_object: 'erp_material_issue', quantity: { $gt: 0 }, reverses: null, ...(through && { ledger_date: { $lte: through } }) }, groupBy: ['item'], aggregations: [{ function: 'min', field: 'ledger_date', alias: 'first' }],
  });
  return new Map(rows.map((row) => [row.item as string, dayText(row.first)]));
};

/**
 * By the item, the first day on which goods had come in that went back later: by a return that names their receipt, or by a reversal (rule 77). An item with such a day whose cost does not say *Returns Counted* was valued
 * by a version that let them leave at the average, and is worked out once more.
 */
export const firstGone = async (ctx: Ctx, items: string[], through?: string) => {
  const FIELDS = ['item', 'ledger_date', 'quantity', 'reverses', 'source_object', 'source_line'] as const;
  const back = await rowsBy(ctx, 'erp_stock_ledger', 'item', items, [...FIELDS], {
    quantity: { $lt: 0 }, reason: { $ne: 'transfer' }, $or: [{ reverses: { $ne: null } }, { source_object: 'erp_purchase_receipt' }], ...(through && { ledger_date: { $lte: through } }),
  });
  const [returns, came] = [new Map<string, string>(), new Map((await rowsBy(ctx, 'erp_stock_ledger', 'id', back.flatMap(({ reverses }) => reverses ?? []), ['ledger_date'])).map((row) => [row.id, row]))];
  await nameReturns(ctx, back, returns, came);
  const first = new Map<string, string>();
  for (const { id, item, reverses } of back) {
    const origin = came.get(returns.get(id) ?? reverses ?? '');
    if (origin && !(first.get(item)! <= dayText(origin.ledger_date))) first.set(item, dayText(origin.ledger_date));
  }
  return first;
};

type Valued = Pick<AppRecord<'erp_item_cost'>, 'valued_through' | 'cost_missing' | 'looked_at'>;
/** Whether something was posted about it that is not in its cost. */
export const isBehind = (cost: Valued | undefined, last: number, before = STILL_NEW) => !(cost?.valued_through && moment(cost.valued_through) - before >= last);
/** The same for the job. An item that waits for an exchange rate does not count as valued, but the job has looked at it: only something new, another rate, or the night tries it again. */
export const isDue = (cost: Valued | undefined, last: number, before: number) => isBehind(cost && { ...cost, valued_through: cost.valued_through ?? (cost.cost_missing ? cost.looked_at : null) }, last, before);

export interface Waiting {
  item: string;
  /** In how many minutes the job will have been at it, when it runs. */
  minutes: number;
  /** It waits for an exchange rate, and the job alone does not help. */
  rate: boolean;
}
/** What a closing through that day waits for. What is dated later changes nothing through it (rule 73), and nobody waits for that. */
export const waitingItems = async (ctx: Ctx, organization: Organization, through: string): Promise<Waiting[]> => {
  const own = organization ? { organization_id: organization } : {};
  const costs = new Map((await allOf(ctx, 'erp_item_cost', own, ['item', 'valued_through', 'cost_missing', 'orders_counted', 'returns_counted', 'looked_at'])).map((cost) => [cost.item, cost]));
  const [now, rated] = [Date.now(), await lastRate(ctx)];
  const back = await firstBack(ctx, own, through);
  const gone = await firstGone(ctx, [...costs.values()].filter((cost) => !cost.returns_counted).map(({ item }) => item), through);
  const old = (item: string) => (back.has(item) && !costs.get(item)?.orders_counted) || gone.has(item);
  return [...(await lastPosted(ctx, own, through))].filter(([item, last]) => isBehind(costs.get(item), last) || old(item)).map(([item, last]) => {
    const run = Math.floor(Math.max(now, last + STILL_NEW) / EVERY) * EVERY + EVERY;
    return { item, minutes: Math.ceil((run - now) / MINUTE) + 1, rate: !old(item) && !isDue(costs.get(item), Math.max(last, rated), STILL_NEW) };
  });
};

/** Whether no run of the job has finished for an hour. */
export const jobIsOff = async (ctx: Ctx) =>
  (await ctx.api.object('sys_job_run').count({ where: { job_name: 'erp_work_out_costs', completed_at: { $gt: new Date(Date.now() - 60 * MINUTE).toISOString() } } })) === 0;

/** The first day on which something counts that was posted after that moment. */
export const firstNewDay = async (ctx: Ctx, item: string, after: string) => {
  const [moved] = await ctx.api.object('erp_stock_ledger').find({ where: { item, posted_at: { $gt: after } }, orderBy: [{ field: 'ledger_date', order: 'asc' }], fields: ['ledger_date'], limit: 1 });
  const [changed] = await ctx.api.object('erp_value_ledger').find({
    where: { item, kind: { $nin: ['average', 'converted'] }, posted_at: { $gt: after } }, orderBy: [{ field: 'value_date', order: 'asc' }], fields: ['value_date'], limit: 1,
  });
  return [...(moved ? [dayText(moved.ledger_date)] : []), ...(changed ? [dayText(changed.value_date)] : [])].sort()[0] ?? null;
};
