import type { AppRecord } from '@objectstack/spec/data';
import { rowsOf, type Ctx } from '../context.js';
import { dayText } from '../days.js';
import type { Organization } from '../exchange-rates.js';
import { NOT_MOVED_WITHIN } from '../only-moved.js';
import { inPages } from '../pages.js';
import { allOf } from '../records.js';
import { nameReturns } from './average.js';
import { isOrderDue } from './order-levels.js';
import { moment, pagesBy, rowsBy, textOf } from './reading.js';

/** Which items the costing job has not caught up with: rules 80 and 88 of docs/stages/03/design.md. The job and *Close Accounts* ask here, so that accounts are never closed while the job still has something to do. */

const MINUTE = 60_000;
/** By how much what was posted before an item was valued counts as new, in milliseconds: a posting says when it was made, and can be seen only when it is done. */
export const STILL_NEW = 2 * MINUTE;
/** *Margins From* of an item of which everything is new. */
export const ALL = textOf(0);
/** How often the job looks. */
const EVERY = 10 * MINUTE;

/** The value rows that say something new about an item. The others are those of the calculation of its average itself. */
export const NOT_BY_THE_AVERAGE = { $and: [{ kind: { $ne: 'average' as const } }, { kind: { $ne: 'converted' as const } }, { kind: { $ne: 'taken_off' as const } }] };

/** When something about each item was posted last: a movement, or what a price, a bill or an added cost changed. With `through`, only of what is dated through that day. What the job itself wrote does not count. */
export const lastPosted = async (ctx: Ctx, which: object, through?: string): Promise<Map<string, number>> => {
  const newest = new Map<string, number>();
  const about = async (object: 'erp_stock_ledger' | 'erp_value_ledger', where: object) => {
    const rows = await rowsOf(ctx, object).aggregate({ where: { ...which, ...where }, groupBy: ['item'], aggregations: [{ function: 'max', field: 'posted_at', alias: 'last' }] });
    for (const { item, last } of rows) newest.set(item, Math.max(newest.get(item) ?? 0, moment(last)));
  };
  const until = through && { $lte: through };
  await about('erp_stock_ledger', { ...(until && { ledger_date: until }) });
  await about('erp_value_ledger', { ...NOT_BY_THE_AVERAGE, ...(until && { value_date: until }) });
  return newest;
};

/** The first day on which something counts that was posted after that moment, or at all. */
export const firstNewDay = async (ctx: Ctx, item: string, after: string | null) => {
  const posted = after && { posted_at: { $gt: after } };
  const [moved] = await ctx.api.object('erp_stock_ledger').find({ where: { item, ...posted }, orderBy: [{ field: 'ledger_date', order: 'asc' }], fields: ['ledger_date'], limit: 1 });
  const [changed] = await ctx.api.object('erp_value_ledger').find({
    where: { item, ...NOT_BY_THE_AVERAGE, ...posted }, orderBy: [{ field: 'value_date', order: 'asc' }], fields: ['value_date'], limit: 1,
  });
  return [...(moved ? [dayText(moved.ledger_date)] : []), ...(changed ? [dayText(changed.value_date)] : [])].sort()[0] ?? null;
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
  const first = new Map<string, string>();
  await pagesBy(ctx, 'erp_stock_ledger', 'item', items, [...FIELDS], {
    quantity: { $lt: 0 }, ...NOT_MOVED_WITHIN, $or: [{ reverses: { $ne: null } }, { source_object: 'erp_purchase_receipt' }], ...(through && { ledger_date: { $lte: through } }),
  }, async (back) => {
    const [returns, came] = [new Map<string, string>(), new Map((await rowsBy(ctx, 'erp_stock_ledger', 'id', back.flatMap(({ reverses }) => reverses ?? []), ['ledger_date'])).map((row) => [row.id, row]))];
    await nameReturns(ctx, back, returns, came);
    for (const { id, item, reverses } of back) {
      const origin = came.get(returns.get(id) ?? reverses ?? '');
      if (origin && !(first.get(item)! <= dayText(origin.ledger_date))) first.set(item, dayText(origin.ledger_date));
    }
  });
  return first;
};

/** After so many runs that ended while they were at an item, the others leave it out: it would keep everything after it from its cost every time. Only the run of the night tries it. */
export const RUNS = 2;
export const isLeftOut = (cost: { runs_ended?: unknown } | undefined) => Number(cost?.runs_ended ?? 0) >= RUNS;

type Valued = Pick<AppRecord<'erp_item_cost'>, 'valued_through' | 'cost_missing' | 'looked_at'>;
/** Whether something was posted about it that is not in its cost. */
export const isBehind = (cost: Valued | undefined, last: number, before = STILL_NEW) => !(cost?.valued_through && moment(cost.valued_through) - before >= last);
/** The same for the job. An item that waits for an exchange rate does not count as valued, but the job has looked at it: only something new, another rate, or the night tries it again. */
export const isDue = (cost: Valued | undefined, last: number, before: number) => isBehind(cost && { ...cost, valued_through: cost.valued_through ?? (cost.cost_missing ? cost.looked_at : null) }, last, before);

/**
 * The products of the work orders that the job has not worked out since something was posted for them that is dated through that day, or since they were finished on one: rule 88 as docs/stages/04/design.md changes it. By the
 * product: when the order changed last. An order that only goes on in the next month holds up nothing. And the services of outside work of which something changed the cost since, as rule 293 of docs/stages/05/design.md has it.
 * `due`: every order that the job still has to work out, with its product and with what waits for it here: the product, if it does, and such services.
 */
const waitingOrders = async (ctx: Ctx, own: object, through: string) => {
  const waiting = new Map<string, number>();
  const due_orders = new Map<string, Due>();
  await inPages(ctx, 'erp_work_order', { ...own, revision: { $gt: 0 } }, ['product', 'finished_on', 'updated_at'], async (orders) => {
    const looked = new Map((await rowsBy(ctx, 'erp_work_order_cost', 'work_order', orders.map(({ id }) => id), ['work_order', 'looked_at', 'in_progress'])).map((cost) => [cost.work_order, cost]));
    const due = orders.filter((order) => isOrderDue(order, looked.get(order.id), STILL_NEW));
    for (const { id, product } of due) due_orders.set(id, { product, waits: [] });
    // Nothing is in progress of an order once the job has settled it.
    const settled = (id: string) => looked.get(id)?.looked_at && (looked.get(id)!.in_progress ?? null) === null;
    const counts = new Set(due.filter(({ id, finished_on }) => finished_on && dayText(finished_on) <= through && !settled(id)).map(({ id }) => id));
    for (const [object, date] of [['erp_production_report', 'report_date'], ['erp_material_issue', 'issue_date']] as const)
      for (const { work_order, posted_at } of await rowsBy(ctx, object, 'work_order', due.map(({ id }) => id), ['work_order', 'posted_at'], { status: { $ne: 'draft' }, [date]: { $lte: through } })) {
        const at = looked.get(work_order)?.looked_at;
        if (!at || moment(posted_at) > moment(at) - STILL_NEW) counts.add(work_order);
      }
    for (const { item, work_order, posted_at } of await rowsBy(ctx, 'erp_outside_cost', 'work_order', due.map(({ id }) => id), ['item', 'work_order', 'posted_at'], { value_date: { $lte: through } })) {
      const at = looked.get(work_order)?.looked_at;
      if (!at || moment(posted_at) > moment(at) - STILL_NEW) {
        due_orders.get(work_order)!.waits.push(item);
        waiting.set(item, Math.max(waiting.get(item) ?? 0, moment(posted_at)));
      }
    }
    for (const { id, product, updated_at } of due) if (counts.has(id)) {
      due_orders.get(id)!.waits.push(product);
      waiting.set(product, Math.max(waiting.get(product) ?? 0, moment(updated_at)));
    }
  });
  return { waiting, due: due_orders };
};
type Due = { product: string; waits: string[] };

/**
 * What waits for these orders, and those of the items `used`, whose work orders wait for one of the items that the runs leave out: the job works out no order that uses such an item, or something that was ever made from one
 * or that such an order makes, and so no run of the day helps them either.
 */
const waitingFor = async (ctx: Ctx, out: string[], orders: Map<string, Due>, used: string[]) => {
  const stuck = new Set<string>();
  if (!out.length) return stuck;
  const into = async (items: Iterable<string>) => rowsBy(ctx, 'erp_item_made_from', 'item', items, ['item', 'product']);
  const all = new Set(out);
  const materials = await rowsBy(ctx, 'erp_work_order_material', 'work_order', orders.keys(), ['work_order', 'item']);
  for (let more = out; more.length;) {
    const made = (await into(more)).map(({ product }) => product);
    const held = materials.filter(({ item }) => more.includes(item)).map(({ work_order }) => orders.get(work_order)!);
    for (const { waits } of held) for (const item of waits) stuck.add(item);
    more = [...new Set([...made, ...held.map(({ product }) => product)])].filter((item) => !all.has(item));
    for (const item of more) all.add(item);
  }
  const of_used = [...(await into(used)), ...materials.filter(({ item }) => used.includes(item)).map(({ item, work_order }) => ({ item, product: orders.get(work_order)!.product }))];
  for (const { item, product } of of_used) if (all.has(product)) stuck.add(item);
  return stuck;
};

export interface Waiting {
  item: string;
  /** In how many minutes the job will have been at it, when it runs. */
  minutes: number;
  /** The runs of the day leave it out, or what its work orders are made from. */
  left_out: boolean;
  /** It waits for an exchange rate, and the job alone does not help. */
  rate: boolean;
}
/** What a closing through that day waits for. What is dated later changes nothing through it (rule 73), and nobody waits for that. */
export const waitingItems = async (ctx: Ctx, organization: Organization, through: string): Promise<Waiting[]> => {
  const own = organization ? { organization_id: organization } : {};
  const costs = new Map((await allOf(ctx, 'erp_item_cost', own, ['item', 'valued_through', 'cost_missing', 'orders_counted', 'returns_counted', 'orders_from', 'looked_at', 'runs_ended'])).map((cost) => [cost.item, cost]));
  const [now, rated] = [Date.now(), await lastRate(ctx)];
  const back = await firstBack(ctx, own, through);
  const gone = await firstGone(ctx, [...costs.values()].filter((cost) => !cost.returns_counted).map(({ item }) => item), through);
  const old = (item: string) => (back.has(item) && !costs.get(item)?.orders_counted) || gone.has(item);
  const { waiting: orders, due } = await waitingOrders(ctx, own, through);
  const all = [...costs.values()];
  const stuck = await waitingFor(ctx, all.filter(isLeftOut).map(({ item }) => item), due, all.filter(({ orders_from }) => orders_from != null).map(({ item }) => item));
  // The job has valued these, and not yet the work orders that used them.
  const again = (item: string) => old(item) || orders.has(item) || costs.get(item)?.orders_from != null;
  const posted = await lastPosted(ctx, own, through);
  for (const item of [...orders.keys(), ...costs.keys()]) if (again(item)) posted.set(item, Math.max(posted.get(item) ?? 0, orders.get(item) ?? 0));
  return [...posted].filter(([item, last]) => isBehind(costs.get(item), last) || again(item)).map(([item, last]) => {
    const run = Math.floor(Math.max(now, last + STILL_NEW) / EVERY) * EVERY + EVERY;
    return { item, left_out: isLeftOut(costs.get(item)) || stuck.has(item), minutes: Math.ceil((run - now) / MINUTE) + 1, rate: !again(item) && !isDue(costs.get(item), Math.max(last, rated), STILL_NEW) };
  });
};

/** Whether no run of the job has finished for an hour. */
export const jobIsOff = async (ctx: Ctx) =>
  (await ctx.api.object('sys_job_run').count({ where: { job_name: 'erp_work_out_costs', completed_at: { $gt: new Date(Date.now() - 60 * MINUTE).toISOString() } } })) === 0;
