import type { AppRecord, AppRecordWrite } from '@objectstack/spec/data';
import type { JobContext } from '@objectstack/spec/system';
import { counted, divided, fromCoins, inCoins } from '../amounts.js';
import type { Ctx } from '../context.js';
import { dayText } from '../days.js';
import { companyCurrency, type Organization } from '../exchange-rates.js';
import { inPages, mixed } from '../pages.js';
import { grouped, inParts, moment, rowsBy } from './reading.js';

/**
 * What was earned on each line that customers were billed: rule 82 of docs/stages/03/design.md. The costing job calls it when the items are valued, and it stops when the job does.
 *
 * - First every line of a bill, a credit or a reversal that was posted since gets its row, those that were posted first before the others. So the newest row says how far that has come.
 * - Then the costs. A row of goods without a cost that does not say *Cost Missing* waits for one, and `margins_from` of an item says that its costs changed: from when on what was posted about it is new. An item is
 *   taken by its row of `erp_item_cost`, as when it is valued. So no cost is written here that another server has already replaced.
 */
const MINUTE = 60_000;
/** Everything about an item is new. */
export const ALL = new Date(0).toISOString();
const AT_ONCE = 500;
type Margin = AppRecord<'erp_sales_margin'>;

/** `again`: the run of the night, which looks a day back. Answers why the first of what was not worked out was not, or undefined. */
export const workOutMargins = async (ctx: JobContext, until: number, before = 2 * MINUTE): Promise<any> => {
  let failure: any;
  const failed = (what: string, error: any) => {
    ctx.log.error(`${what} was not worked out: ${error?.message ?? error?.code ?? error}`);
    failure ??= error;
  };
  const currencies = new Map<Organization, string | null>();
  const currencyOf = async (organization: Organization) => {
    if (!currencies.has(organization)) currencies.set(organization, await companyCurrency(ctx, organization));
    return currencies.get(organization)!;
  };
  await addLines(ctx, until, before, currencyOf).catch((error) => failed('The margin of the newest bills', error));
  for (const { item, organization_id } of mixed(await itemsDue(ctx))) {
    if (Date.now() > until) break;
    await costsOf(ctx, item, await currencyOf(organization_id), until).catch((error) => failed(`The margin of item ${item}`, error));
  }
  return failure;
};

/** Every line of what was posted since the newest row was made, less `before`: a posting says when it was made and can be seen only when it is done. */
const addLines = async (ctx: Ctx, until: number, before: number, currencyOf: (organization: Organization) => Promise<string | null>) => {
  const [newest] = await ctx.api.object('erp_sales_margin').find({ orderBy: [{ field: 'posted_at', order: 'desc' }], fields: ['id', 'posted_at'], limit: 1 });
  let from = newest ? new Date(moment(newest.posted_at) - before).toISOString() : ALL;
  const seen = new Set<string>();
  while (Date.now() <= until) {
    const bills = await ctx.api.object('erp_sales_bill').find({
      where: { posted_at: { $gte: from }, status: { $ne: 'draft' }, kind: { $ne: 'opening' } }, orderBy: [{ field: 'posted_at', order: 'asc' }],
      fields: ['id', 'posted_at', 'kind', 'status', 'bill_date', 'customer', 'organization_id'], limit: 100,
    });
    const fresh = bills.filter(({ id }) => !seen.has(id));
    for (const { id } of fresh) seen.add(id);
    if (fresh.length) await addRows(ctx, fresh, currencyOf);
    if (bills.length < 100) return;
    // All of them at one moment: what is left of that moment comes tonight.
    from = fresh.length ? new Date(moment(bills.at(-1)!.posted_at)).toISOString() : new Date(moment(from) + 1).toISOString();
  }
};

const addRows = async (ctx: Ctx, bills: AppRecord<'erp_sales_bill'>[], currencyOf: (organization: Organization) => Promise<string | null>) => {
  const of = new Map(bills.map((bill) => [bill.id, bill]));
  const lines = await rowsBy(ctx, 'erp_sales_bill_line', 'sales_bill', of.keys(), ['sales_bill', 'item', 'base_quantity', 'base_unit', 'company_amount', 'order_line', 'movement_line', 'price_only']);
  const items = new Map((await rowsBy(ctx, 'erp_item', 'id', lines.flatMap(({ item }) => item ?? []), ['kind', 'item_group'])).map((item) => [item.id, item]));
  for (const some of inParts(lines, AT_ONCE)) {
    const add = async () => {
      const there = new Set((await rowsBy(ctx, 'erp_sales_margin', 'sales_bill_line', some.map(({ id }) => id), ['sales_bill_line'])).map((row) => row.sales_bill_line));
      const rows = [];
      for (const line of some) {
        if (there.has(line.id)) continue;
        const { bill_date, customer, posted_at, organization_id, kind, status } = of.get(line.sales_bill)!;
        if (!(await currencyOf(organization_id))) continue;
        const item = line.item ? items.get(line.item)! : null;
        const sign = (kind === 'credit') === (status === 'reversal') ? 1 : -1;
        const amount = sign * Number(line.company_amount);
        rows.push({
          sales_bill_line: line.id, margin_date: dayText(bill_date), posted_at: new Date(posted_at!).toISOString(), customer, item: line.item ?? null, item_group: item?.item_group ?? null,
          quantity: item && !line.price_only ? sign * Number(line.base_quantity) : null, unit: item ? line.base_unit : null, amount, cost_missing: false, ...(organization_id && { organization_id }),
          // Goods wait for their cost, and so does a credit *price only* of goods: it has none, but it is not known what was earned while the cost of the item is missing.
          ...(item && item.kind !== 'service' ? { cost: null, margin: null } : { cost: 0, margin: amount }),
        });
      }
      if (rows.length) await ctx.api.object('erp_sales_margin').insert(rows);
    };
    // Another server that adds the same has them now.
    await add().catch((error: any) => { if (error?.code !== 'DUPLICATE_RECORD') throw error; return add(); });
  }
};

/** Items whose costs changed since their margins were worked out, and those of which a line waits. */
const itemsDue = async (ctx: Ctx) => {
  const changed: Record<string, any>[] = [];
  await inPages(ctx, 'erp_item_cost', { margins_from: { $ne: null } }, ['item', 'organization_id'], async (rows) => { changed.push(...rows); });
  const waiting = await ctx.api.object('erp_sales_margin').aggregate({ where: WAITS, groupBy: ['item', 'organization_id'], aggregations: [{ function: 'count', alias: 'lines' }] });
  return [...new Map([...changed, ...waiting].map((row) => [row.item as string, { item: row.item as string, organization_id: row.organization_id as Organization }])).values()];
};
const WAITS = { cost: null, cost_missing: false };

/** The costs of the lines of one item: of all of them, or of those whose goods something new was posted about, and of those that wait. Each part in a transaction of its own, which begins with the item. */
const costsOf = async (ctx: JobContext, item: string, currency: string | null, until: number) => {
  const Costs = ctx.api.object('erp_item_cost');
  const cost = await Costs.findOne({ where: { item }, fields: ['id', 'cost_missing', 'valued_through', 'margins_from'] });
  // Goods that never moved have no row and cost nothing. Those that are not valued yet are, in one of the next runs.
  if (!currency || (!cost && (await ctx.api.object('erp_stock_ledger').findOne({ where: { item }, fields: ['id'] })))) return;
  if (cost && !cost.valued_through && !cost.cost_missing) return;
  const margins_from = cost?.margins_from ?? null;
  const changed = margins_from && moment(margins_from) > 0 ? await linesChanged(ctx, item, new Date(margins_from).toISOString()) : null;

  const work = async (rows: Margin[]) => {
    for (const some of inParts(rows, AT_ONCE)) {
      if (Date.now() > until) return false;
      await ctx.api.transaction(async () => {
        // Whoever values the item waits, or is waited for. ⛔ Read what it costs only then.
        if (cost) await Costs.update({ item }, { multi: true, where: { id: cost.id, item } });
        const now = cost && (await Costs.findOne({ where: { id: cost.id }, fields: ['id', 'cost_missing'] }));
        await writeCosts(ctx, some, Boolean(now?.cost_missing), currency);
      }, { require: true });
    }
    return true;
  };
  const every = async (where: object) => {
    for (let last = ''; ;) {
      const rows = await ctx.api.object('erp_sales_margin').find({ where: { ...where, item, id: { $gt: last } }, fields: MARGIN, orderBy: [{ field: 'id', order: 'asc' }], limit: 1000 });
      if (!rows.length) return true;
      last = rows.at(-1)!.id;
      if (!(await work(rows))) return false;
    }
  };
  if (margins_from === null) return void (await every(WAITS));
  if (!(changed ? (await work(await rowsBy(ctx, 'erp_sales_margin', 'sales_bill_line', changed, MARGIN))) && (await every(WAITS)) : await every({}))) return;
  // Unless the item was valued again meanwhile.
  await Costs.update({ margins_from: null }, { multi: true, where: { id: cost!.id, margins_from, valued_through: cost!.valued_through ?? null } });
};
const MARGIN: (keyof Margin & string)[] = ['id', 'sales_bill_line', 'quantity', 'amount', 'cost', 'margin', 'cost_missing'];

/** The lines of bills whose goods left, came back or were valued since: by the rows of both ledgers that are new. */
const linesChanged = async (ctx: Ctx, item: string, posted: string) => {
  const LINE = ['source_object', 'source_line', 'reverses'] as const;
  const since = { posted_at: { $gt: posted } };
  const rows = await rowsBy(ctx, 'erp_stock_ledger', 'item', [item], [...LINE], since);
  const valued = await rowsBy(ctx, 'erp_value_ledger', 'item', [item], ['stock_ledger'], { ...since, kind: 'average' });
  rows.push(...(await rowsBy(ctx, 'erp_stock_ledger', 'id', valued.map(({ stock_ledger }) => stock_ledger), [...LINE])));
  rows.push(...(await rowsBy(ctx, 'erp_stock_ledger', 'id', rows.flatMap(({ reverses }) => reverses ?? []), [...LINE])));
  const of = (object: string) => rows.filter((row) => row.source_object === object).map((row) => row.source_line);
  const orderLines = (await rowsBy(ctx, 'erp_delivery_line', 'id', of('erp_delivery'), ['order_line'])).flatMap((line) => line.order_line ?? []);
  const bills = [...(await rowsBy(ctx, 'erp_sales_bill_line', 'order_line', orderLines, [])), ...(await rowsBy(ctx, 'erp_sales_bill_line', 'movement_line', of('erp_stock_movement'), []))];
  return bills.map(({ id }) => id);
};

/** What everything costs that was delivered on goods lines, less what came back. */
interface Delivered {
  quantity: bigint;
  amount: bigint;
}
/** Rule 82: its part of what was delivered and did not come back. When all came back, of what was delivered; when nothing is delivered any more, nothing. */
export const costOf = (quantity: bigint, rows: Delivered[]) => {
  const total = (some: Delivered[]) => some.reduce((sum, row) => ({ quantity: sum.quantity - row.quantity, amount: sum.amount - row.amount }), { quantity: 0n, amount: 0n });
  const out = rows.filter((row) => row.quantity < 0n);
  const kept = total(rows);
  const { quantity: all, amount } = kept.quantity === 0n ? total(out) : kept;
  return all === 0n ? 0n : divided(quantity * amount, all);
};

const writeCosts = async (ctx: Ctx, margins: Margin[], missing: boolean, currency: string) => {
  const lines = new Map((await rowsBy(ctx, 'erp_sales_bill_line', 'id', margins.map((row) => row.sales_bill_line), ['order_line', 'movement_line', 'price_only'])).map((line) => [line.id, line]));
  const goods = missing ? new Map<string, Delivered[]>() : await deliveredOn(ctx, [...lines.values()], currency);
  const next = new Map<string, Pick<Margin, 'cost' | 'margin' | 'cost_missing'>>();
  for (const row of margins) {
    const line = lines.get(row.sales_bill_line)!;
    const cost = missing ? null : line.price_only ? 0n : costOf(counted(row.quantity), goods.get((line.order_line ?? line.movement_line)!) ?? []);
    const values = { cost: cost === null ? null : fromCoins(cost, currency), margin: cost === null ? null : fromCoins(inCoins(row.amount, currency) - cost, currency), cost_missing: missing };
    const same = (field: 'cost' | 'margin') => (row[field] ?? null) === null ? values[field] === null : values[field] !== null && Number(row[field]) === values[field];
    if (!same('cost') || !same('margin') || Boolean(row.cost_missing) !== missing) next.set(row.id, values);
  }
  // Each of them gets another amount, and one update for each takes most of the time of a run. So they are taken away and put back, in this transaction.
  const Margins = ctx.api.object('erp_sales_margin');
  for (const some of inParts(await rowsBy(ctx, 'erp_sales_margin', 'id', next.keys(), KEPT), 100)) {
    await Margins.delete({ multi: true, where: { id: { $in: some.map(({ id }) => id) }, item: some[0].item! } });
    await Margins.insert(some.map((row) => ({ ...Object.fromEntries(['id' as const, ...KEPT].map((field) => [field, row[field]])), margin_date: dayText(row.margin_date), posted_at: new Date(row.posted_at).toISOString(), ...next.get(row.id)! }) as AppRecordWrite<'erp_sales_margin'>));
  }
};
/** What does not follow from the cost. */
const KEPT = ['sales_bill_line', 'margin_date', 'posted_at', 'customer', 'item', 'item_group', 'quantity', 'unit', 'amount', 'organization_id'] as const satisfies (keyof Margin)[];

/** By the line of the order, or of the movement when the goods had none: what left on it and what came back, and what each is worth. Whatever was reversed counts neither way. */
const deliveredOn = async (ctx: Ctx, lines: { order_line?: string | null; movement_line?: string | null }[], currency: string) => {
  const named = (field: 'order_line' | 'movement_line') => [...new Set(lines.flatMap((line) => line[field] ?? []))];
  const deliveries = new Map((await rowsBy(ctx, 'erp_delivery_line', 'order_line', named('order_line'), ['order_line'])).map((line) => [line.id, line.order_line]));
  const ROW: ('source_line' | 'quantity' | 'reverses')[] = ['source_line', 'quantity', 'reverses'];
  const rows = [
    ...(await rowsBy(ctx, 'erp_stock_ledger', 'source_line', deliveries.keys(), ROW, { source_object: 'erp_delivery', reverses: null })),
    ...(await rowsBy(ctx, 'erp_stock_ledger', 'source_line', named('movement_line'), ROW, { source_object: 'erp_stock_movement', reverses: null })),
  ];
  const undone = new Set((await rowsBy(ctx, 'erp_stock_ledger', 'reverses', rows.map(({ id }) => id), ['reverses'])).map((row) => row.reverses));
  const counts = rows.filter(({ id }) => !undone.has(id));
  const amounts = new Map<string, bigint>();
  for (const { stock_ledger, amount } of await rowsBy(ctx, 'erp_value_ledger', 'stock_ledger', counts.map(({ id }) => id), ['stock_ledger', 'amount'])) amounts.set(stock_ledger, (amounts.get(stock_ledger) ?? 0n) + inCoins(amount, currency));
  const goods = grouped(counts, (row) => deliveries.get(row.source_line) ?? row.source_line);
  return new Map([...goods].map(([line, some]) => [line, some.map((row): Delivered => ({ quantity: counted(row.quantity), amount: amounts.get(row.id) ?? 0n }))]));
};
