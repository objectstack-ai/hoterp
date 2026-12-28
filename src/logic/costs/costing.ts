import type { AppRecord } from '@objectstack/spec/data';
import type { JobContext } from '@objectstack/spec/system';
import { rowsOf, type Ctx } from '../context.js';
import { dayText } from '../days.js';
import { companyCurrency } from '../exchange-rates.js';
import { inPages, mixed } from '../pages.js';
import { valueItem, type ValueItem } from './average.js';
import { fillInCreditedShort } from './credited-short.js';
import { ALL, workOutMargins } from './margins.js';
import { holdBehind } from './holding.js';
import { inParts, moment, rowsBy } from './reading.js';
import { valueMovementLines, valueOrderLines } from './value-rows.js';

/**
 * The costing job: rule 80 and *How it is posted* of docs/stages/03/design.md.
 *
 * - One item in one transaction, so that a run that is stopped half way has valued some items, and none by half. First its row of `erp_item_cost` is taken, on condition that nobody has valued the item since it
 *   was looked at: so several servers may run at once, and each goes through the items in an order of its own.
 * - An item is due when something about it was posted after its *Valued Through* less two minutes: a posting says when it was made and can be seen only when it is done. Valuing an item twice changes nothing.
 * - What came in for an order in another currency has no cost while there is no exchange rate for it. An item with such goods is worked out like any other and does not count as valued: its *Valued Through* stays
 *   empty. It is tried again when something about it is posted, by the next run after somebody entered or changed a rate, and every night.
 * - An item that an earlier version valued says that a cost is missing, and `erp_goods_without_cost` does not say of which goods. It is worked out once more from the first of them on.
 * - An item that a version before rule 129 of docs/stages/04/design.md valued is worked out once more from the first day on which some of it came back from a work order.
 * - A run stops after eight of its ten minutes, and the next one goes on. An item that cannot be valued does not keep the others from it: it is in the log, and the run has failed in the end.
 *
 * ⚠ The moments are those of the servers that post and of the one that runs the job: a body cannot ask the database for the time. Their clocks have to agree within 60 seconds, which README.md tells whoever installs it.
 */
const MINUTE = 60_000;
type ItemCost = AppRecord<'erp_item_cost'>;
type Newest = Map<string, number>;
interface Run {
  value: ValueItem;
  /** By how much what was posted before an item was valued counts as new, in milliseconds. */
  before: number;
  /** Whether it looks for an exchange rate that was missing. */
  again: boolean;
  until: number;
}

/** Every ten minutes. */
export const workOutCosts = (ctx: JobContext) => workOutCostsWith(ctx, valueItem);
/**
 * Once a night, for what a server posted that hung for longer, or whose clock was wrong: every item that something was posted about since a day before it was valued. And every item under *Costs missing*.
 */
export const workOutCostsAgain = (ctx: JobContext) => workOutCostsWith(ctx, valueItem, { before: 24 * 60 * MINUTE, again: true });

/** With a calculation of their own for the tests of this file. */
export const workOutCostsWith = async (ctx: JobContext, value: ValueItem, { before = 2 * MINUTE, again = false } = {}) => {
  const until = Date.now() + 8 * MINUTE;
  // With very many credits it takes several runs, and leaves each of them time for the items.
  const filled = await fillInCreditedShort(ctx, Date.now() + 2 * MINUTE).then(() => undefined, (error) => {
    ctx.log.error(`What was credited short before this version was not worked out: ${error?.message ?? error?.code ?? error}`);
    return error;
  });
  const failure = await valueItems(ctx, { value, before, again, until });
  const other = await workOutMargins(ctx, until, before);
  if (failure ?? other ?? filled) throw failure ?? other ?? filled;
};

/** When something about each of these items was posted last: a movement, or what a price, a bill or an added cost changed. What the job itself wrote does not count. */
const lastPosted = async (ctx: Ctx, items: string[]): Promise<Newest> => {
  const newest: Newest = new Map();
  const about = async (object: 'erp_stock_ledger' | 'erp_value_ledger', where: object) => {
    const rows = await rowsOf(ctx, object).aggregate({ where: { item: { $in: items }, ...where }, groupBy: ['item'], aggregations: [{ function: 'max', field: 'posted_at', alias: 'last' }] });
    for (const { item, last } of rows) newest.set(item, Math.max(newest.get(item) ?? 0, moment(last)));
  };
  await about('erp_stock_ledger', {});
  await about('erp_value_ledger', { kind: { $ne: 'average' } });
  return newest;
};

/** When somebody entered or changed an exchange rate last. */
const lastRate = async (ctx: Ctx) => {
  const [rate] = await ctx.api.object('sys_exchange_rate').find({ orderBy: [{ field: 'updated_at', order: 'desc' }], fields: ['id', 'updated_at'], limit: 1 });
  return rate ? moment(rate.updated_at) : 0;
};

/** Of these items, those of which goods have no cost and the first of them is not listed. By the item: the day on which it came in. */
const notListed = async (ctx: Ctx, costs: ItemCost[]) => {
  const missing = costs.filter((cost) => cost.cost_missing && cost.missing_since);
  if (!missing.length) return new Map<string, string>();
  const rows = await ctx.api.object('erp_goods_without_cost').aggregate({ where: { item: { $in: missing.map(({ item }) => item) } }, groupBy: ['item'], aggregations: [{ function: 'min', field: 'ledger_date', alias: 'first' }] });
  const first = new Map(rows.map((row) => [row.item, dayText(row.first)]));
  return new Map(missing.map((cost) => [cost.item, dayText(cost.missing_since)] as const).filter(([item, since]) => !(first.has(item) && first.get(item)! <= since)));
};

/**
 * Of these items, those that were valued by a version that did not know what comes back from work orders, and of which some came back. By the item: the first day of that. The others are in order as they are, and
 * nobody asks again.
 */
const cameBackBefore = async (ctx: Ctx, costs: ItemCost[]) => {
  const old = costs.filter((cost) => !cost.orders_counted);
  if (!old.length) return new Map<string, string>();
  const rows = await ctx.api.object('erp_stock_ledger').aggregate({
    where: { item: { $in: old.map(({ item }) => item) }, source_object: 'erp_material_issue', quantity: { $gt: 0 }, reverses: null }, groupBy: ['item'], aggregations: [{ function: 'min', field: 'ledger_date', alias: 'first' }],
  });
  const first = new Map(rows.map((row) => [row.item as string, dayText(row.first)]));
  const others = old.filter(({ item }) => !first.has(item));
  for (const some of inParts(others, 200)) await ctx.api.object('erp_item_cost').update({ orders_counted: true }, { multi: true, where: { id: { $in: some.map(({ id }) => id) } } });
  return first;
};

/** Values every item that is due. Answers why the first of those that were not valued was not, or undefined. */
const valueItems = async (ctx: JobContext, { value, before, again, until }: Run): Promise<any> => {
  const Costs = ctx.api.object('erp_item_cost');
  let failure: any;
  const currencies = new Map<unknown, string | null>();
  const seen = new Set<string>();
  const rated = await lastRate(ctx);
  await inPages(ctx, 'erp_item', {}, ['code', 'base_unit', 'organization_id'], async (items) => {
    if (Date.now() > until) return;
    const newest = await lastPosted(ctx, items.map(({ id }) => id));
    const costs = new Map((await rowsBy(ctx, 'erp_item_cost', 'item', newest.keys(), ['item', 'valued_through', 'cost_missing', 'missing_since', 'orders_counted', 'updated_at'])).map((cost) => [cost.item, cost]));
    // From an earlier version: each from the first day that this one works out in another way.
    const old = await notListed(ctx, [...costs.values()]);
    for (const [item, day] of await cameBackBefore(ctx, [...costs.values()])) if (!(old.get(item)! <= day)) old.set(item, day);
    const isNew = (item: string, last: number) => {
      const cost = costs.get(item);
      // One that waits for a rate was worked out when its row was written last.
      const through = cost?.valued_through ?? (cost?.cost_missing ? cost.updated_at : null);
      return !(through && moment(through) - before >= last);
    };
    const waitsForRate = (item: string) => costs.get(item)?.cost_missing && !costs.get(item)!.valued_through && isNew(item, rated);
    const due = items.filter(({ id }) => newest.has(id) && (isNew(id, newest.get(id)!) || old.has(id) || waitsForRate(id) || (again && costs.get(id)?.cost_missing)));
    for (const { id, code, base_unit, organization_id } of mixed(due)) {
      if (Date.now() > until) return;
      // Nothing has a cost, and no item counts as valued, until the company has chosen its currency.
      if (!currencies.has(organization_id)) currencies.set(organization_id, await companyCurrency(ctx, organization_id));
      if (!currencies.get(organization_id)) continue;
      try {
        // Before the transaction: in it, two servers that make the row at once would lose what else they did.
        if (!costs.has(id)) await Costs.insert({ item: id, unit: base_unit, ...(organization_id && { organization_id }) }).catch((error: any) => { if (error?.code !== 'DUPLICATE_RECORD') throw error; });
        const cost = costs.get(id) ?? (await Costs.findOne({ where: { item: id }, fields: ['id', 'item', 'valued_through', 'organization_id'] }))!;
        if (!cost.valued_through || (again && cost.cost_missing)) {
          if (!(await valueOldDocuments(ctx, id, Boolean(cost.valued_through), organization_id, seen, until))) return;
          if (!old.has(id) && !isNew(id, newest.get(id)!) && !isNew(id, (await lastPosted(ctx, [id])).get(id)!)) {
            // There is still no rate for it. It has been looked at now, so that it is not until another one is entered.
            if (!cost.valued_through) await Costs.update({ item: id }, { multi: true, where: { id: cost.id, valued_through: null } });
            continue;
          }
        }
        await ctx.api.transaction(() => valueOne(ctx, value, cost, before, old.get(id)), { require: true });
      } catch (error: any) {
        ctx.log.error(`The cost of ${code} was not worked out: ${error?.message ?? error?.code ?? error}`);
        failure ??= error;
      }
    }
  });
  return failure;
};

const valueOne = async (ctx: Ctx, value: ValueItem, { id, item, valued_through }: ItemCost, before: number, old?: string) => {
  const Costs = ctx.api.object('erp_item_cost');
  // Whoever writes this row first values the item, and the other one waits here and then finds that it is done.
  if ((await Costs.update({ item }, { multi: true, where: { id, valued_through: valued_through ?? null } })) !== 1) return;
  const { organization_id, cost_missing, margins_from } = (await Costs.findOne({ where: { id }, fields: ['id', 'organization_id', 'cost_missing', 'margins_from'] }))!;
  // Whatever is posted from now on may or may not be read below: so it is new for the next run.
  const now = new Date().toISOString();
  const since = valued_through ? new Date(moment(valued_through) - before).toISOString() : null;
  const news = since ? await firstNewDay(ctx, item, since) : null;
  const from = since && old && !(news && news < old) ? old : news;
  const figures = await value(ctx, { item, from, organization_id });
  const waits = figures.cost_missing && (await ordersWithoutCost(ctx, await cameWithoutPrice(ctx, item))).length > 0;
  // What is new for the margins of the item. All of it, when it is valued for the first time and when its cost was missing or is now: then they say so.
  const all = !since || Boolean(cost_missing) !== figures.cost_missing;
  await Costs.update({ ...figures, orders_counted: true, valued_through: waits ? null : now, margins_from: all ? ALL : margins_from ?? since }, { multi: true, where: { id } });
};

/** The first day on which something counts that was posted after that moment. */
const firstNewDay = async (ctx: Ctx, item: string, after: string) => {
  const [moved] = await ctx.api.object('erp_stock_ledger').find({ where: { item, posted_at: { $gt: after } }, orderBy: [{ field: 'ledger_date', order: 'asc' }], fields: ['ledger_date'], limit: 1 });
  const [changed] = await ctx.api.object('erp_value_ledger').find({
    where: { item, kind: { $ne: 'average' }, posted_at: { $gt: after } }, orderBy: [{ field: 'value_date', order: 'asc' }], fields: ['value_date'], limit: 1,
  });
  return [...(moved ? [dayText(moved.ledger_date)] : []), ...(changed ? [dayText(changed.value_date)] : [])].sort()[0] ?? null;
};

/**
 * *Upgrading*: before an item is valued for the first time, what came in of it before costs were kept gets the value rows that the posting would have written. It adds only what is missing, so it may come again after a
 * run that was stopped. Answers false when the time of the run is over.
 *
 * Each document has a transaction of its own and gets the rows of all its lines at once: first the purchase order or the movement is taken, as a posting does, so whoever posts for it waits, or is waited for. ⛔ Never in
 * the transaction of the item: that would take a document of a hundred items a hundred times, and two servers would wait for each other at every one (docs/stages/03/trials.md). `seen` are those that this run has done:
 * what has no cost would bring them back with every item.
 *
 * A receipt for an order stays without a row when there is no exchange rate for it, neither of the day the order was first confirmed nor of a later one. `valued`: the item was valued before, and only such orders are left.
 */
const valueOldDocuments = async (ctx: Ctx, item: string, valued: boolean, organization: string | null | undefined, seen: Set<string>, until: number) => {
  const came = await cameWithoutPrice(ctx, item);
  const documents = [
    ...(await (valued ? ordersWithoutCost : ordersOf)(ctx, came)).map((id) => ({ object: 'erp_purchase_order' as const, id })),
    ...(valued ? [] : came.filter((row) => row.source_object === 'erp_stock_movement').map((row) => ({ object: 'erp_stock_movement' as const, id: row.source_record }))),
  ];
  for (const { object, id } of documents) {
    if (seen.has(id)) continue;
    if (Date.now() > until) return false;
    await ctx.api.transaction(() => valueDocument(ctx, object, id, organization), { require: true });
    seen.add(id);
  }
  return true;
};

/** What came in of the item and has no price, or none yet. */
const cameWithoutPrice = async (ctx: Ctx, item: string) => {
  const priced = new Set((await rowsBy(ctx, 'erp_value_ledger', 'item', [item], ['stock_ledger'], { kind: 'price' })).map((row) => row.stock_ledger));
  return (await rowsBy(ctx, 'erp_stock_ledger', 'item', [item], ['source_object', 'source_record', 'source_line'], { reverses: null, quantity: { $gt: 0 }, reason: { $ne: 'transfer' } })).filter(({ id }) => !priced.has(id));
};
type Came = Awaited<ReturnType<typeof cameWithoutPrice>>;
const orderLinesOf = async (ctx: Ctx, came: Came) => {
  const received = came.filter((row) => row.source_object === 'erp_purchase_receipt').map((row) => row.source_line);
  return rowsBy(ctx, 'erp_purchase_order_line', 'id', (await rowsBy(ctx, 'erp_purchase_receipt_line', 'id', received, ['order_line'])).map((line) => line.order_line!), ['purchase_order']);
};
const ordersOf = async (ctx: Ctx, came: Came) => (await orderLinesOf(ctx, came)).map((line) => line.purchase_order);
/** The orders of these goods that say nothing about their cost, not even that they have no price: they are from before costs were kept, and there is no exchange rate for them. */
const ordersWithoutCost = async (ctx: Ctx, came: Came) => {
  const lines = await orderLinesOf(ctx, came);
  const known = new Set((await rowsBy(ctx, 'erp_purchase_order_cost', 'purchase_order_line', lines.map(({ id }) => id), ['purchase_order_line'])).map((cost) => cost.purchase_order_line));
  return lines.filter(({ id }) => !known.has(id)).map((line) => line.purchase_order);
};

const valueDocument = async (ctx: Ctx, object: 'erp_purchase_order' | 'erp_stock_movement', id: string, organization: string | null | undefined) => {
  await holdBehind(ctx, id, { [object]: [id] });
  const by = { posted_at: new Date().toISOString(), posted_by: null };
  // The rows say where they come from: the order that has the price, or the movement itself.
  if (object === 'erp_purchase_order') {
    const { order_number } = (await ctx.api.object(object).findOne({ where: { id }, fields: ['id', 'order_number'] }))!;
    const lines = new Map((await rowsBy(ctx, 'erp_purchase_order_line', 'purchase_order', [id], ['line_number'])).map((line) => [line.id, line]));
    await valueOrderLines(ctx, [...lines.keys()], { ...by, of: (line) => ({ object, record: id, number: order_number!, line: lines.get(line) }) }, organization);
  } else {
    const { movement_number } = (await ctx.api.object(object).findOne({ where: { id }, fields: ['id', 'movement_number'] }))!;
    const lines = new Map((await rowsBy(ctx, 'erp_stock_movement_line', 'stock_movement', [id], ['line_number'])).map((line) => [line.id, line]));
    await valueMovementLines(ctx, [...lines.keys()], { ...by, of: (line) => ({ object, record: id, number: movement_number!, line: lines.get(line) }) }, organization);
  }
};
