import { counted } from '../amounts.js';
import type { Ctx } from '../context.js';
import { dayText } from '../days.js';
import { valueTogether, type Conversion, type Valued } from './average-days.js';
import { CONVERSION, ownOf, readItem, writeValued, type Figures, type Read } from './average.js';
import { byConversion, conversionsOf, itemsOf } from './lines-of-conversions.js';
import { ALL } from './margins.js';
import { moment, rowsBy, sortedBy } from './reading.js';
import { JOINING } from './ring-days.js';
import { inForce } from './value-rows.js';
import { firstNewDay } from './waiting.js';

/**
 * Items that conversions join are valued in one transaction: rules 364 and 365 of docs/stages/07/design.md. Which items those are is looked for before it, with light queries, and once more in it, because the days that
 * have to be worked out can reach further back than what is new, and because a conversion may have been posted since. When it finds more, nothing is written, and it begins again with all of them.
 */
type Organization = string | null | undefined;
export interface Together {
  /** By how much what was posted before an item was valued counts as new, in milliseconds. */
  before: number;
  looked_at: string;
  organization: Organization;
  /** Of these items, those that an earlier version valued in another way, with the first day of that. */
  old(items: string[]): Promise<Map<string, string>>;
  /** Before an item is valued for the first time: false when the time of the run is over. */
  prepare(item: string): Promise<boolean>;
  /** Whether goods of the item have no cost because an exchange rate is missing. */
  waits(item: string): Promise<boolean>;
}
type Force = NonNullable<Awaited<ReturnType<typeof inForce>>>;

/** Of these items, those that were ever converted, or that something was converted into. */
export const everConverted = async (ctx: Ctx, items: string[]) =>
  new Set(items.length ? (await ctx.api.object('erp_stock_ledger').aggregate({ where: { item: { $in: items }, source_object: CONVERSION }, groupBy: ['item'], aggregations: [{ function: 'count', alias: 'rows' }] })).map(({ item }) => item as string) : []);

/** Values this item and all that conversions join with it. Answers the items that need no more in this run, or null when its time is over. */
export const valueJoined = async (ctx: Ctx, item: string, how: Together): Promise<string[] | null> => {
  const start: News = new Map();
  const force = (await inForce(ctx, how.organization))!; // the job looks before
  // Every round adds an item or an earlier day, so there is an end to it.
  for (let [items, reach] = [[item], undefined as string | undefined]; ;) {
    if (!(await withJoined(ctx, items, start, reach, how))) return null;
    const all = [...start.keys()];
    const done = await ctx.api.transaction(() => valueThese(ctx, all, force, how), { require: true });
    if (!('more' in done)) return done.items;
    [items, reach] = [done.more, done.first];
  }
};

/** Fills `start` with these items and those that conversions join with them, each with the first day on which something is new. `reach`: conversions from that day on count at least. */
const withJoined = async (ctx: Ctx, items: string[], start: News, reach: string | undefined, how: Together) => {
  const seen = new Set<string>();
  for (let [fresh, from] = [items.filter((item) => !start.has(item)), '']; ;) {
    const costs = await costsOf(ctx, fresh, how.organization);
    for (const { item, valued_through } of costs) if (!valued_through && !(await how.prepare(item))) return false;
    for (const [item, day] of await newsOf(ctx, costs, how)) start.set(item, day);
    const first = earliest([...start.values(), reach]) ?? (await firstDay(ctx, items[0]));
    // An earlier day can bring conversions of items that were asked about already.
    const some = first === from ? fresh : [...start.keys()];
    from = first;
    const rows = await rowsBy(ctx, 'erp_stock_ledger', 'item', some, ['source_record'], { source_object: CONVERSION, reverses: null, ledger_date: { $gte: from } });
    const conversions = [...new Set(rows.map(({ source_record }) => source_record))].filter((id) => !seen.has(id));
    for (const id of conversions) seen.add(id);
    fresh = (await itemsOf(ctx, conversions)).filter((item) => !start.has(item));
    if (!fresh.length) return true;
  }
};

type Cost = { id: string; item: string; valued_through?: string | null };
/** Their rows of `erp_item_cost`, made where there is none. ⛔ Not in the transaction: two servers that make one at once would lose what else they did. */
const costsOf = async (ctx: Ctx, items: string[], organization: Organization): Promise<Cost[]> => {
  const read = () => rowsBy(ctx, 'erp_item_cost', 'item', items, ['item', 'valued_through']);
  const there = await read();
  const has = new Set(there.map(({ item }) => item));
  const without = await rowsBy(ctx, 'erp_item', 'id', items.filter((item) => !has.has(item)), ['base_unit']);
  for (const { id, base_unit } of without)
    await ctx.api.object('erp_item_cost').insert({ item: id, unit: base_unit, ...(organization && { organization_id: organization }) }).catch((error: any) => { if (error?.code !== 'DUPLICATE_RECORD') throw error; });
  return without.length ? read() : there;
};

/** By the item, the first day on which something is new about it, or null. */
type News = Map<string, string | null>;
const newsOf = async (ctx: Ctx, costs: Cost[], { before, old }: Pick<Together, 'before' | 'old'>): Promise<News> => {
  const earlier = await old(costs.map(({ item }) => item));
  const news: News = new Map();
  for (const { item, valued_through } of costs)
    news.set(item, valued_through ? earliest([await firstNewDay(ctx, item, new Date(moment(valued_through) - before).toISOString()), earlier.get(item)]) : await firstDay(ctx, item));
  return news;
};
const earliest = (days: Iterable<string | null | undefined>): string | null => [...days].filter((day): day is string => Boolean(day)).sort()[0] ?? null;
/** The day of its first movement: an item is worked out from there when nothing about it is new. */
const firstDay = async (ctx: Ctx, item: string) => dayText((await ctx.api.object('erp_stock_ledger').find({ where: { item }, orderBy: [{ field: 'ledger_date', order: 'asc' }], fields: ['ledger_date'], limit: 1 }))[0].ledger_date);

/** In the transaction: takes the items, looks again, and values them all. */
const valueThese = async (ctx: Ctx, items: string[], force: Force, how: Together): Promise<{ items: string[] } | { more: string[]; first: string }> => {
  const Costs = ctx.api.object('erp_item_cost');
  const some = sortedBy(await rowsBy(ctx, 'erp_item_cost', 'item', items, ['item', 'valued_through']), ({ id }) => id);
  // Always in this order, so that two servers never wait for each other. Whoever writes a row first values the items, and the other one finds that it is done.
  for (const { id, item, valued_through } of some) if ((await Costs.update({ item }, { multi: true, where: { id, valued_through: valued_through ?? null } })) !== 1) return { items: [] };
  const costs = await rowsBy(ctx, 'erp_item_cost', 'item', items, ['item', 'valued_through', 'cost_missing', 'margins_from']);
  // Whatever is posted from now on may or may not be read below: so it is new for the next run.
  const now = new Date().toISOString();
  const from = earliest((await newsOf(ctx, costs, how)).values()) ?? (await firstDay(ctx, items[0]));
  const { read, first } = await readTogether(ctx, items, from, force);

  const lines = byConversion([...read.values()].flatMap(({ ledger }) => [...ledger.values()]), first);
  const others = (await itemsOf(ctx, [...lines.keys()])).filter((item) => !read.has(item));
  if (others.length) return { more: others, first };
  const conversions = await conversionsOf(ctx, lines);
  const figures = await writeTogether(ctx, read, conversions, from, first, force);
  for (const { id, item, valued_through, cost_missing, margins_from } of costs) {
    const own = figures.get(item)!;
    const all = !valued_through || Boolean(cost_missing) !== own.cost_missing;
    const waits = own.cost_missing && (await how.waits(item));
    await Costs.update({
      ...own, orders_counted: true, returns_counted: true, looked_at: how.looked_at, valued_through: waits ? null : now, margins_from: all ? ALL : margins_from ?? new Date(moment(valued_through) - how.before).toISOString(),
    }, { multi: true, where: { id } });
  }
  return { items };
};

/** What is stored about them, of each from the same day on: the earliest that one of them needs. */
export const readTogether = async (ctx: Ctx, items: string[], from: string, force: Force, through?: string) => {
  const read = new Map<string, Read>();
  let first = from;
  for (let again = true; again;) {
    again = false;
    for (const item of items) {
      if (read.get(item)?.first === first) continue;
      const own = await readItem(ctx, item, from, force, through, first);
      read.set(item, own);
      if (own.first! < first) [first, again] = [own.first!, true];
    }
  }
  return { read, first };
};

/** These items and all that conversions join with them, worked out from a day on with what is dated through another one. Nothing is written. */
export const workedOut = async (ctx: Ctx, items: string[], from: string, force: Force, through: string) => {
  for (const all = new Set(items); ;) {
    const { read, first } = await readTogether(ctx, [...all], from, force, through);
    const lines = byConversion([...read.values()].flatMap(({ ledger }) => [...ledger.values()]), first);
    const others = (await itemsOf(ctx, [...lines.keys()])).filter((item) => !all.has(item));
    if (!others.length) return valueTogether({ items: new Map([...read].map(([item, own]) => [item, ownOf(own)])), conversions: await conversionsOf(ctx, lines), first, from, open: force.open }, JOINING);
    for (const item of others) all.add(item);
  }
};

const writeTogether = async (ctx: Ctx, read: Map<string, Read>, conversions: Conversion[], from: string, first: string, force: Force) => {
  const valued = valueTogether({ items: new Map([...read].map(([item, own]) => [item, ownOf(own)])), conversions, first, from, open: force.open }, JOINING);
  const { since, brought } = missingOver(read, valued, conversions, first);
  const figures = new Map<string, Figures>();
  for (const [item, own] of read) {
    const some = valued.get(item)!;
    const more = [...(brought.get(item) ?? [])].map((row) => ({ row, day: dayText(own.ledger.get(row)!.ledger_date), quantity: counted(own.ledger.get(row)!.quantity), amount: 0n }));
    figures.set(item, await writeValued(ctx, item, own, { ...some, missing: [...some.missing, ...more] }, since.get(item) ?? null, force));
  }
  return figures;
};

/** Rule 364, *Costs missing*: `since` which day an item misses a cost, by itself or because a conversion brought it goods of one that does, and by the item the rows that were `brought` so. */
const missingOver = (read: Map<string, Read>, valued: Map<string, Valued>, conversions: Conversion[], first: string) => {
  const since = new Map<string, string>();
  for (const [item, { cost }] of read) {
    const before = cost.missing_since ? dayText(cost.missing_since) : '';
    const day = earliest([before < first ? before : null, valued.get(item)!.missing_since]);
    if (day) since.set(item, day);
  }
  const rows = [...read].flatMap(([item, { ledger }]) => [...ledger.values()].map((row) => ({ item, row })));
  const itemOf = new Map(rows.map(({ item, row }) => [row.id, item]));
  const reversed = new Set(rows.map(({ row }) => row.reverses));
  const brought = new Map<string, Set<string>>();
  for (let again = true; again;) {
    again = false;
    for (const conv of conversions) {
      if (reversed.has(conv.lines[0]) || !conv.out.some((row) => since.get(itemOf.get(row)!)! <= conv.day)) continue;
      for (const { row, weight } of conv.in) {
        const item = itemOf.get(row)!;
        if (weight === 0n || brought.get(item)?.has(row)) continue;
        if (!brought.has(item)) brought.set(item, new Set());
        brought.get(item)!.add(row);
        if (!(since.get(item)! <= conv.day)) since.set(item, conv.day);
        again = true;
      }
    }
  }
  return { since, brought };
};
