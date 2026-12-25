import type { AppRecord } from '@objectstack/spec/data';
import type { JobContext } from '@objectstack/spec/system';
import { rowsOf, type Ctx } from '../context.js';
import { dayText } from '../days.js';
import { companyCurrency } from '../exchange-rates.js';
import { inPages, mixed } from '../pages.js';
import { valueItem, type ValueItem } from './average.js';
import { workOutMargins } from './margins.js';
import { moment, rowsBy } from './reading.js';
import { valueMovementLines, valueOrderLines } from './value-rows.js';

/**
 * The costing job: rule 80 and *How it is posted* of docs/stages/03/design.md.
 *
 * - One item in one transaction, so that a run that is stopped half way has valued some items, and none by half. First its row of `erp_item_cost` is taken, on condition that nobody has valued the item since it
 *   was looked at: so several servers may run at once, and each goes through the items in an order of its own.
 * - An item is due when something about it was posted after its *Valued Through* less two minutes: a posting says when it was made and can be seen only when it is done. Valuing an item twice changes nothing.
 * - A run stops after eight of its ten minutes, and the next one goes on. An item that cannot be valued does not keep the others from it: it is in the log, and the run has failed in the end.
 *
 * ⚠ The moments are those of the servers that post and of the one that runs the job: a body cannot ask the database for the time. Their clocks have to agree within two minutes.
 */
const MINUTE = 60_000;
type ItemCost = AppRecord<'erp_item_cost'>;
type Newest = Map<string, number>;

/** Every ten minutes. */
export const workOutCosts = (ctx: JobContext) => workOutCostsWith(ctx, valueItem);
/** Once a night, for what a server posted that hung for longer, or whose clock was wrong: every item that something was posted about since a day before it was valued. */
export const workOutCostsAgain = (ctx: JobContext) => workOutCostsWith(ctx, valueItem, 24 * 60 * MINUTE);

/** With a calculation of their own for the tests of this file. */
export const workOutCostsWith = async (ctx: JobContext, value: ValueItem | null, before = 2 * MINUTE) => {
  if (!value) return;
  const until = Date.now() + 8 * MINUTE;
  const failure = await valueItems(ctx, value, before, until);
  await workOutMargins(ctx, until);
  if (failure) throw failure;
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

/** Values every item that is due. Answers why the first of those that were not valued was not, or undefined. */
const valueItems = async (ctx: JobContext, value: ValueItem, before: number, until: number): Promise<any> => {
  const Costs = ctx.api.object('erp_item_cost');
  let failure: any;
  const currencies = new Map<unknown, string | null>();
  const seen = new Set<string>();
  await inPages(ctx, 'erp_item', {}, ['code', 'base_unit', 'organization_id'], async (items) => {
    if (Date.now() > until) return;
    const newest = await lastPosted(ctx, items.map(({ id }) => id));
    const costs = new Map((await rowsBy(ctx, 'erp_item_cost', 'item', newest.keys(), ['item', 'valued_through'])).map((cost) => [cost.item, cost]));
    const due = items.filter(({ id }) => {
      const through = costs.get(id)?.valued_through;
      return newest.has(id) && !(through && moment(through) - before >= newest.get(id)!);
    });
    for (const { id, code, base_unit, organization_id } of mixed(due)) {
      if (Date.now() > until) return;
      // Nothing has a cost, and no item counts as valued, until the company has chosen its currency.
      if (!currencies.has(organization_id)) currencies.set(organization_id, await companyCurrency(ctx, organization_id));
      if (!currencies.get(organization_id)) continue;
      try {
        // Before the transaction: in it, two servers that make the row at once would lose what else they did.
        if (!costs.has(id)) await Costs.insert({ item: id, unit: base_unit, ...(organization_id && { organization_id }) }).catch((error: any) => { if (error?.code !== 'DUPLICATE_RECORD') throw error; });
        const cost = costs.get(id) ?? (await Costs.findOne({ where: { item: id }, fields: ['id', 'item', 'valued_through', 'organization_id'] }))!;
        if (!cost.valued_through && !(await valueOldDocuments(ctx, id, organization_id, seen, until))) return;
        await ctx.api.transaction(() => valueOne(ctx, value, cost, before), { require: true });
      } catch (error: any) {
        ctx.log.error(`The cost of ${code} was not worked out: ${error?.message ?? error?.code ?? error}`);
        failure ??= error;
      }
    }
  });
  return failure;
};

const valueOne = async (ctx: Ctx, value: ValueItem, { id, item, valued_through }: ItemCost, before: number) => {
  const Costs = ctx.api.object('erp_item_cost');
  // Whoever writes this row first values the item, and the other one waits here and then finds that it is done.
  if ((await Costs.update({ item }, { multi: true, where: { id, valued_through: valued_through ?? null } })) !== 1) return;
  const { organization_id } = (await Costs.findOne({ where: { id }, fields: ['id', 'organization_id'] }))!;
  // Whatever is posted from now on may or may not be read below: so it is new for the next run.
  const now = new Date().toISOString();
  const from = valued_through ? await firstNewDay(ctx, item, new Date(moment(valued_through) - before).toISOString()) : null;
  const figures = await value(ctx, { item, from, organization_id });
  await Costs.update({ ...figures, valued_through: now }, { multi: true, where: { id } });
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
 * A receipt for an order stays without a row when there is no exchange rate for it, neither of the day the order was first confirmed nor of a later one. The item then has a cost that is missing, and counts as valued
 * all the same: closing the accounts would else wait for ever.
 */
const valueOldDocuments = async (ctx: Ctx, item: string, organization: string | null | undefined, seen: Set<string>, until: number) => {
  const priced = new Set((await rowsBy(ctx, 'erp_value_ledger', 'item', [item], ['stock_ledger'], { kind: 'price' })).map((row) => row.stock_ledger));
  const came = (await rowsBy(ctx, 'erp_stock_ledger', 'item', [item], ['source_object', 'source_record', 'source_line', 'quantity'], { reverses: null, reason: { $ne: 'transfer' } }))
    .filter((row) => Number(row.quantity) > 0 && !priced.has(row.id));
  const of = (object: string) => came.filter((row) => row.source_object === object);
  const receiptLines = await rowsBy(ctx, 'erp_purchase_receipt_line', 'id', of('erp_purchase_receipt').map((row) => row.source_line), ['order_line']);
  const orderLines = await rowsBy(ctx, 'erp_purchase_order_line', 'id', receiptLines.map((line) => line.order_line!), ['purchase_order']);
  const documents = [
    ...orderLines.map((line) => ({ object: 'erp_purchase_order' as const, id: line.purchase_order })), ...of('erp_stock_movement').map((row) => ({ object: 'erp_stock_movement' as const, id: row.source_record })),
  ];
  for (const { object, id } of documents) {
    if (seen.has(id)) continue;
    if (Date.now() > until) return false;
    await ctx.api.transaction(() => valueDocument(ctx, object, id, organization), { require: true });
    seen.add(id);
  }
  return true;
};

const valueDocument = async (ctx: Ctx, object: 'erp_purchase_order' | 'erp_stock_movement', id: string, organization: string | null | undefined) => {
  await hold(ctx, object, id);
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

/** Takes a document by writing the status it has. Whoever posts for it waits until this transaction ends. */
const hold = async (ctx: Ctx, object: 'erp_purchase_order' | 'erp_stock_movement', id: string) => {
  const Documents = rowsOf(ctx, object);
  for (let tries = 1; tries <= 100; tries++) {
    const { status } = (await Documents.findOne({ where: { id }, fields: ['id', 'status'] }))!;
    if ((await Documents.update({ status }, { multi: true, where: { id, status } })) === 1) return;
  }
  throw new Error(`The document ${id} changes all the time`);
};
