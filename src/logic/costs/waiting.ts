import type { AppRecord } from '@objectstack/spec/data';
import { rowsOf, type Ctx } from '../context.js';
import type { Organization } from '../exchange-rates.js';
import { allOf } from '../records.js';
import { moment } from './reading.js';

/** Which items the costing job has not caught up with: rules 80 and 88 of docs/stages/03/design.md. The job and *Close Accounts* ask here, so that accounts are never closed while the job still has something to do. */

const MINUTE = 60_000;
/** By how much what was posted before an item was valued counts as new, in milliseconds: a posting says when it was made, and can be seen only when it is done. */
export const STILL_NEW = 2 * MINUTE;
/** How often the job looks. */
const EVERY = 10 * MINUTE;

/** When something about each item was posted last: a movement, or what a price, a bill or an added cost changed. What the job itself wrote does not count. */
export const lastPosted = async (ctx: Ctx, which: object): Promise<Map<string, number>> => {
  const newest = new Map<string, number>();
  const about = async (object: 'erp_stock_ledger' | 'erp_value_ledger', where: object) => {
    const rows = await rowsOf(ctx, object).aggregate({ where: { ...which, ...where }, groupBy: ['item'], aggregations: [{ function: 'max', field: 'posted_at', alias: 'last' }] });
    for (const { item, last } of rows) newest.set(item, Math.max(newest.get(item) ?? 0, moment(last)));
  };
  await about('erp_stock_ledger', {});
  await about('erp_value_ledger', { kind: { $ne: 'average' } });
  return newest;
};

type Valued = Pick<AppRecord<'erp_item_cost'>, 'valued_through' | 'cost_missing' | 'updated_at'>;
/** Whether something was posted about it that is not in its cost. */
export const isBehind = (cost: Valued | undefined, last: number, before = STILL_NEW) => !(cost?.valued_through && moment(cost.valued_through) - before >= last);
/** The same for the job. An item that waits for an exchange rate does not count as valued, but it was worked out when its row was written last: only something new, or the night, tries it again. */
export const isDue = (cost: Valued | undefined, last: number, before: number) => isBehind(cost && { ...cost, valued_through: cost.valued_through ?? (cost.cost_missing ? cost.updated_at : null) }, last, before);

export interface Waiting {
  item: string;
  /** In how many minutes the job will have been at it, when it runs. */
  minutes: number;
  /** It waits for an exchange rate, and the job alone does not help. */
  rate: boolean;
}
export const waitingItems = async (ctx: Ctx, organization: Organization): Promise<Waiting[]> => {
  const own = organization ? { organization_id: organization } : {};
  const costs = new Map((await allOf(ctx, 'erp_item_cost', own, ['item', 'valued_through', 'cost_missing', 'updated_at'])).map((cost) => [cost.item, cost]));
  const now = Date.now();
  return [...(await lastPosted(ctx, own))].filter(([item, last]) => isBehind(costs.get(item), last)).map(([item, last]) => {
    const run = Math.floor(Math.max(now, last + STILL_NEW) / EVERY) * EVERY + EVERY;
    return { item, minutes: Math.ceil((run - now) / MINUTE) + 1, rate: !isDue(costs.get(item), last, STILL_NEW) };
  });
};

/** Whether no run of the job has finished for an hour. */
export const jobIsOff = async (ctx: Ctx) =>
  (await ctx.api.object('sys_job_run').count({ where: { job_name: 'erp_work_out_costs', completed_at: { $gt: new Date(Date.now() - 60 * MINUTE).toISOString() } } })) === 0;
