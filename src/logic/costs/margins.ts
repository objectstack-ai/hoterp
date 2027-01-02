import type { AppRecord } from '@objectstack/spec/data';
import type { JobContext } from '@objectstack/spec/system';
import { counted, divided, fromCoins, inCoins } from '../amounts.js';
import type { Ctx } from '../context.js';
import { dayText } from '../days.js';
import { companyCurrency, type Organization } from '../exchange-rates.js';
import { onOneServer } from '../one-server.js';
import { inPages, many, mixed } from '../pages.js';
import { grouped, inParts, moment, rowsBy, sortedBy, textOf } from './reading.js';
import { ALL, STILL_NEW } from './waiting.js';

/**
 * What was earned on each line that customers were billed: rule 82 of docs/stages/03/design.md. A job of its own does it, a few minutes after the costing job. The two never wait for each other:
 * what one of them writes of an item, it writes in a transaction that begins with the item's row of `erp_item_cost`.
 *
 * - First every line of a bill, a credit or a reversal that was posted since gets its row, those that were posted first before the others. So the newest row says how far that has come.
 * - Then the costs. A row of goods without a cost that does not say *Cost Missing* waits for one, and `margins_from` of an item says that its costs changed: from when on what was posted about it is new. An item is
 *   taken by its row of `erp_item_cost`, as when it is valued. So no cost is written here that another server has already replaced.
 */
const MINUTE = 60_000;
const AT_ONCE = 500;
/** So many new rows of a ledger are looked at at once, with all that were posted at the moment of the last of them. test/costs/costing-room.ts makes it 2. */
const NEW_AT_ONCE = 2_000;
type Margin = AppRecord<'erp_sales_margin'>;

/** Every ten minutes. */
export const workOutMargins = (ctx: JobContext) => workOutWith(ctx, false);
/** Once a night, for what a server posted that hung for longer, or whose clock was wrong: it looks a day back. */
export const workOutMarginsAgain = (ctx: JobContext) => workOutWith(ctx, true);

const workOutWith = (ctx: JobContext, again: boolean) => onOneServer(ctx, 'work_out_margins', again, (held, asked) => workOutAll(held, asked ? 24 * 60 * MINUTE : STILL_NEW));

const workOutAll = async (ctx: JobContext, before: number) => {
  const until = Date.now() + 8 * MINUTE;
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
  // The list of runs has this alone.
  if (failure) throw failure;
};

/** Every line of what was posted since the newest row was made, less `before`: a posting says when it was made and can be seen only when it is done. */
const addLines = async (ctx: Ctx, until: number, before: number, currencyOf: (organization: Organization) => Promise<string | null>) => {
  const [newest] = await ctx.api.object('erp_sales_margin').find({ orderBy: [{ field: 'posted_at', order: 'desc' }], fields: ['id', 'posted_at'], limit: 1 });
  let from = newest ? textOf(moment(newest.posted_at) - before) : ALL;
  /** Those of the moment `from` that have their rows. */
  let seen = new Set<string>();
  while (Date.now() <= until) {
    const bills = await ctx.api.object('erp_sales_bill').find({
      where: { posted_at: { $gte: from }, status: { $ne: 'draft' }, kind: { $ne: 'opening' } }, orderBy: [{ field: 'posted_at', order: 'asc' }],
      fields: ['id', 'posted_at', 'kind', 'status', 'bill_date', 'customer', 'organization_id', 'last_line_number'], limit: 100,
    });
    const fresh = bills.filter(({ id }) => !seen.has(id));
    // ⛔ A bill can have thousands of lines, and then not all of these bills at once.
    for (let next = 0; next < fresh.length;) {
      const first = next;
      for (let lines = 0; lines < NEW_AT_ONCE && next < fresh.length; next++) lines += Number(fresh[next].last_line_number ?? 0);
      await addRows(ctx, fresh.slice(first, next), currencyOf);
    }
    if (bills.length < 100) return;
    // All of them at one moment: what is left of that moment comes tonight.
    const last = fresh.length ? moment(bills.at(-1)!.posted_at) : moment(from) + 1;
    seen = new Set([...(last === moment(from) ? seen : []), ...bills.filter(({ posted_at }) => moment(posted_at) === last).map(({ id }) => id)]);
    from = textOf(last);
  }
};

const addRows = async (ctx: Ctx, bills: AppRecord<'erp_sales_bill'>[], currencyOf: (organization: Organization) => Promise<string | null>) => {
  const of = new Map(bills.map((bill) => [bill.id, bill]));
  // ⛔ In the order in which the bills were posted: the newest row says how far this has come, so no part may hold a line of a bill that was posted after one whose lines are in a later part.
  const place = new Map(bills.map(({ id }, at) => [id, at]));
  const found = await rowsBy(ctx, 'erp_sales_bill_line', 'sales_bill', of.keys(), ['sales_bill', 'item', 'base_quantity', 'base_unit', 'company_amount', 'order_line', 'movement_line', 'price_only']);
  const lines = sortedBy(found, (line) => place.get(line.sales_bill)!);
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
        // A credit and its reversal have the amounts of a bill and of its reversal, and so says the kind which way they count. A reversal has the opposite amounts of what it reverses, but the same quantities.
        const credits = kind === 'credit' ? -1 : 1;
        const [amount, sign] = [credits * Number(line.company_amount), status === 'reversal' ? -credits : credits];
        rows.push({
          sales_bill_line: line.id, margin_date: dayText(bill_date), posted_at: textOf(posted_at!), customer, item: line.item ?? null, item_group: item?.item_group ?? null,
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
  const work = async (rows: Margin[]) => {
    for (const some of inParts(rows, AT_ONCE)) {
      if (Date.now() > until) return false;
      await ctx.api.transaction(async () => {
        // Whoever values the item waits, or is waited for. ⛔ Read what it costs only then.
        if (cost) await Costs.update({ item }, many({ id: cost.id, item }));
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
  let margins_from = cost?.margins_from ?? null;
  if (margins_from === null) return void (await every(WAITS));
  // Unless the item was valued again meanwhile: then what that changed is new too.
  const getOn = async (next: string | null) => {
    const own = await Costs.update({ margins_from: next }, many({ id: cost!.id, margins_from, valued_through: cost!.valued_through ?? null }));
    margins_from = next;
    return own === 1;
  };
  if (moment(margins_from) <= 0) return void ((await every({})) && (await getOn(null)));
  // ⛔ In parts, the oldest first, and each is done for good: a cost that is entered late can change very many rows, and then the next run goes on where this one was stopped.
  for (let from = moment(margins_from); ;) {
    const to = await partEnds(ctx, item, from);
    for (const lines of inParts(await linesChanged(ctx, item, from, to), AT_ONCE)) if (!(await work(await rowsBy(ctx, 'erp_sales_margin', 'sales_bill_line', lines, MARGIN)))) return;
    if (to === undefined) break;
    from = to + 1;
    if (!(await getOn(textOf(from)))) return;
  }
  if (await every(WAITS)) await getOn(null);
};
const MARGIN: (keyof Margin & string)[] = ['id', 'sales_bill_line', 'quantity', 'amount', 'cost', 'margin', 'cost_missing'];

/** What the job writes when it values an item. Of the other rows of value nothing changes a margin before it did. */
const VALUED = { kind: 'average' as const };
/** The moment at which a part of what is new ends that begins at that one, or nothing when it has all that is left. */
const partEnds = async (ctx: Ctx, item: string, from: number) => {
  const posted_at = { $gte: textOf(from) };
  const query = { orderBy: [{ field: 'posted_at' as const, order: 'asc' as const }], fields: ['posted_at' as const], limit: 1, offset: NEW_AT_ONCE };
  const [moved] = await ctx.api.object('erp_stock_ledger').find({ where: { item, posted_at }, ...query });
  const [valued] = await ctx.api.object('erp_value_ledger').find({ where: { item, posted_at, ...VALUED }, ...query });
  const ends = [moved, valued].flatMap((row) => (row ? [moment(row.posted_at)] : []));
  return ends.length ? Math.min(...ends) : undefined;
};
/** The lines of bills whose goods left, came back or were valued from that moment through the other: by the rows of both ledgers that are new. */
const linesChanged = async (ctx: Ctx, item: string, from: number, to: number | undefined) => {
  const LINE = ['source_object', 'source_line', 'reverses'] as const;
  // A database can keep more of a moment than its milliseconds.
  const during = { posted_at: { $gte: textOf(from), ...(to !== undefined && { $lt: textOf(to + 1) }) } };
  const rows = await rowsBy(ctx, 'erp_stock_ledger', 'item', [item], [...LINE], during);
  const valued = await rowsBy(ctx, 'erp_value_ledger', 'item', [item], ['stock_ledger'], { ...during, ...VALUED });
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
  for (const row of margins) {
    const line = lines.get(row.sales_bill_line)!;
    const cost = missing ? null : line.price_only ? 0n : costOf(counted(row.quantity), goods.get((line.order_line ?? line.movement_line)!) ?? []);
    const next = { cost: cost === null ? null : fromCoins(cost, currency), margin: cost === null ? null : fromCoins(inCoins(row.amount, currency) - cost, currency), cost_missing: missing };
    const same = (field: 'cost' | 'margin') => (row[field] ?? null) === null ? next[field] === null : next[field] !== null && Number(row[field]) === next[field];
    if (same('cost') && same('margin') && Boolean(row.cost_missing) === missing) continue;
    await ctx.api.object('erp_sales_margin').update(next, many({ id: row.id, sales_bill_line: row.sales_bill_line }));
  }
};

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
