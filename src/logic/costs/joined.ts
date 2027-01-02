import type { AppRecord } from '@objectstack/spec/data';
import { counted } from '../amounts.js';
import type { Ctx } from '../context.js';
import { dayText } from '../days.js';
import { many } from '../pages.js';
import { valueTogether, type Conversion, type Own, type Valued } from './average-days.js';
import { aroundItem, averageToday, averageWithout, begin, JOINED, readDays, write, type Figures, type Force, type How, type LeftOut, type Read } from './average.js';
import { broughtOfThese, withoutThese } from './left-out.js';
import { asMakings, byConversion, CONVERSION, conversionsOf, itemsOf } from './lines-of-conversions.js';
import { madeAround } from './order-making.js';
import { grouped, inParts, moment, rowsBy, textOf } from './reading.js';
import { JOINING } from './ring-days.js';
import { inForce } from './value-rows.js';
import { STILL_NEW } from './waiting.js';

/**
 * Items that conversions join are valued in one transaction: rules 364 and 365 of docs/stages/07/design.md. Which items those are is looked for before it, with light queries, and once more in it, because the days that
 * have to be worked out can reach further back than what is new, and because a conversion may have been posted since. When it finds more, nothing is written, and it begins again with all of them.
 */
type ItemCost = AppRecord<'erp_item_cost'>;
export interface Together {
  organization: string | null | undefined;
  /** What is left out while orders of a circle take turns. */
  without?: LeftOut;
  /** Their rows of `erp_item_cost`, made where there is none. */
  costs(items: string[]): Promise<ItemCost[]>;
  /** What an item needs before it is valued: false when the time of the run is over. */
  prepare(cost: ItemCost): Promise<boolean>;
  /** Of these items, the first day on which something is new, or null. */
  news(costs: ItemCost[]): Promise<Map<string, string | null>>;
  /** Writes what the item costs, in the transaction. `now`: when that began to read what there is. */
  keep(cost: ItemCost, figures: Figures, orders: string[], now: string): Promise<unknown>;
}
export interface ValuedTogether {
  item: string;
  cost: string;
  orders: string[];
  first: string | null;
}

/** Of these items, those that were ever converted, or that something was converted into. */
export const everConverted = async (ctx: Ctx, items: string[]) =>
  new Set(items.length ? (await ctx.api.object('erp_stock_ledger').aggregate({ where: { item: { $in: items }, source_object: CONVERSION }, groupBy: ['item'], aggregations: [{ function: 'count', alias: 'rows' }] })).map(({ item }) => item as string) : []);

/**
 * Values this item and all that conversions join with it. Answers what was valued, or null when the time of the run is over. Nothing when no conversion joins it with another one on the days that are worked out, unless it
 * is `sure` that one does.
 */
export const valueJoined = async (ctx: Ctx, item: string, how: Together, sure: boolean): Promise<ValuedTogether[] | null | undefined> => {
  const force = (await inForce(ctx, how.organization))!; // the job looks before
  const start: News = new Map();
  // Every round adds an item or an earlier day, so there is an end to it.
  for (let [items, reach] = [[item], undefined as string | undefined]; ;) {
    const found = await withJoined(ctx, items, start, reach, how);
    if (found === null) return null;
    if (!found && !sure) return undefined;
    const done = await ctx.api.transaction(() => valueThese(ctx, [...start.keys()], reach, force, how), { require: true });
    if (!('more' in done)) return done.valued;
    [items, reach] = [done.more, done.first];
  }
};

/** By the item, the first day on which something is new about it, or null. */
type News = Map<string, string | null>;
/** Fills `start` with these items and those that conversions join with them. `reach`: conversions from that day on count at least. Answers whether there is a conversion, or null when the time is over. */
const withJoined = async (ctx: Ctx, items: string[], start: News, reach: string | undefined, how: Together) => {
  const seen = new Set<string>();
  for (let [fresh, from] = [items.filter((item) => !start.has(item)), '']; ;) {
    const costs = await how.costs(fresh);
    for (const cost of costs) if (!(await how.prepare(cost))) return null;
    for (const [item, day] of await how.news(costs)) start.set(item, day);
    const first = earliest([...start.values(), reach]) ?? (await firstDay(ctx, items[0]));
    // An earlier day can bring conversions of items that were asked about already.
    const some = first === from ? fresh : [...start.keys()];
    from = first;
    const rows = await rowsBy(ctx, 'erp_stock_ledger', 'item', some, ['source_record', 'reverses'], { source_object: CONVERSION, ledger_date: { $gte: from } });
    // A reversal belongs to the day of what it takes back.
    const undone = await rowsBy(ctx, 'erp_stock_ledger', 'id', rows.flatMap(({ reverses }) => reverses ?? []), ['source_record']);
    const conversions = [...new Set([...rows.filter(({ reverses }) => !reverses), ...undone].map(({ source_record }) => source_record))].filter((id) => !seen.has(id));
    for (const id of conversions) seen.add(id);
    fresh = [...new Set([...(await itemsOf(ctx, conversions)), ...(await broughtRound(ctx, conversions))])].filter((item) => !start.has(item));
    if (!fresh.length) return seen.size > 0;
  }
};
/**
 * Rule 133 of docs/stages/04/design.md: what work orders and these conversions made on a day on which both take one of the items round. A conversion that is posted or reversed changes how all items of that circle are valued,
 * also one that is on none of its lines.
 */
const broughtRound = async (ctx: Ctx, conversions: string[]) => {
  const items = new Set<string>();
  for (const [item, own] of grouped(await asMakings(ctx, conversions), ({ product }) => product)) {
    const days = new Set(own.map(({ made }) => made[0].day));
    const around = await madeAround(ctx, item, days);
    if (around.some(({ conversion }) => !conversion) && around.some(({ used }) => used.some((some) => some.item === item && days.has(some.day)))) for (const { product } of around) items.add(product);
  }
  return items;
};
const earliest = (days: Iterable<string | null | undefined>): string | null => [...days].filter((day): day is string => Boolean(day)).sort()[0] ?? null;
/** The day of its first movement: an item is worked out from there when nothing about it is new. */
export const firstDay = async (ctx: Ctx, item: string) => dayText((await ctx.api.object('erp_stock_ledger').find({ where: { item }, orderBy: [{ field: 'ledger_date', order: 'asc' }], fields: ['ledger_date'], limit: 1 }))[0].ledger_date);

/** In the transaction: takes the items, looks again, and values them all. */
const valueThese = async (ctx: Ctx, items: string[], reach: string | undefined, force: Force, how: Together): Promise<{ valued: ValuedTogether[] } | { more: string[]; first: string }> => {
  const Costs = ctx.api.object('erp_item_cost');
  // Always in the order of the database, so that two servers never wait for each other. Whoever writes a row first values the items, and the other one finds that it is done.
  for (const { id, item, valued_through } of await rowsBy(ctx, 'erp_item_cost', 'item', items, ['item', 'valued_through'])) if ((await Costs.update({ item }, many({ id, valued_through: valued_through ?? null }))) !== 1) return { valued: [] };
  const costs = await how.costs(items);
  // Whatever is posted from now on may or may not be read below: so it is new for the next run.
  const now = textOf();
  const from = earliest((await how.news(costs)).values()) ?? (await firstDay(ctx, items[0]));
  const done = await workOutThese(ctx, items, { from, force, reach, without: how.without });
  if ('more' in done) return done;
  const { read, first, valued, since, brought } = done;
  const anew = how.without ? [] : await judgedByConversions(ctx, costs);
  const answer: ValuedTogether[] = [];
  for (const cost of costs) {
    const { item } = cost;
    const own = read.get(item)!;
    const some = valued.get(item)!;
    const more = [...(brought.get(item) ?? [])].map((row) => ({ row, day: dayText(own.ledger.get(row)!.ledger_date), quantity: counted(own.ledger.get(row)!.quantity), amount: 0n }));
    const orders = new Set<string>(answer.length ? [] : anew);
    const { figures } = await write(ctx, { item, cost, force, through: undefined, without: how.without }, { ...own, valued: { ...some, missing: [...some.missing, ...more] }, last_day: null, changes: [] }, orders, since.get(item) ?? null);
    await how.keep(cost, figures, [...orders], now);
    answer.push({ item, cost: cost.id, orders: [...orders], first });
  }
  return { valued: answer };
};

/**
 * Rule 131 of docs/stages/04/design.md: what a conversion brought in can carry an order that used what it had made, so one that was posted or reversed since these items were valued can change the answer. These orders are
 * looked at once more, by the next run too when this one is stopped.
 */
const judgedByConversions = async (ctx: Ctx, costs: ItemCost[]) => {
  const items = costs.map(({ item }) => item);
  const valued = costs.every(({ valued_through }) => valued_through) ? Math.min(...costs.map(({ valued_through }) => moment(valued_through!))) : null;
  const where = { item: { $in: items }, source_object: CONVERSION, ...(valued !== null && { posted_at: { $gt: textOf(valued - STILL_NEW) } }) };
  if (!(await ctx.api.object('erp_stock_ledger').findOne({ where, fields: ['id'] }))) return [];
  const orders = (await rowsBy(ctx, 'erp_work_order_cost', 'item', items, ['work_order'], { used_later: true })).map(({ work_order }) => work_order);
  for (const some of inParts(orders, 200)) await ctx.api.object('erp_work_order_cost').update({ looked_at: null }, many({ work_order: { $in: some } }));
  return orders;
};

type Asked = Pick<How, 'from' | 'force' | 'through' | 'without' | 'reach' | 'round'>;
/** What is stored about them, of each from the same day on: the earliest that one of them needs. */
export const readTogether = async (ctx: Ctx, items: string[], asked: Asked) => {
  const read = new Map<string, Read>();
  let first = asked.reach && asked.reach < asked.from! ? asked.reach : asked.from!;
  for (let again = true; again;) {
    again = false;
    for (const item of items) {
      if (read.get(item)?.first === first) continue;
      const how: How = { round: aroundItem, ...asked, item, reach: first, joined: true };
      const begun = await begin(ctx, how);
      const own = await readDays(ctx, how, begun, { first: begun.first });
      const day = 'earlier' in own ? own.earlier : own.first!;
      if (day < first) [first, again] = [day, true];
      if (!('earlier' in own)) read.set(item, own);
    }
  }
  return { read, first };
};
/** What valueTogether has to know of an item, without what is left out. */
export const ownOf = ({ moved, absent, written, opening, last_known, circles }: Read, first: string): Own => {
  const rows = withoutThese(moved, absent, first, opening.quantity);
  const there = new Set(rows.map(({ id }) => id));
  return { rows, written: written.filter(({ row }) => there.has(row)), opening, last_known, circles };
};

interface WorkedOutTogether extends ReturnType<typeof missingOver> {
  read: Map<string, Read>;
  first: string;
  valued: Map<string, Valued>;
}
/** These items worked out from a day on, or the others that conversions join with them on these days. Nothing is written. */
const workOutThese = async (ctx: Ctx, items: string[], asked: Asked): Promise<WorkedOutTogether | { more: string[]; first: string }> => {
  for (let { without } = asked; ;) {
    const { read, first } = await readTogether(ctx, items, { ...asked, without });
    const rows = [...read.values()].flatMap(({ ledger }) => [...ledger.values()]);
    const lines = byConversion(rows, first);
    const others = (await itemsOf(ctx, [...lines.keys()])).filter((item) => !read.has(item));
    if (others.length) return { more: others, first };
    // One that took of what is left out brought nothing. What it took of the rest left all the same.
    const there = new Set(rows.map(({ id }) => id));
    const conversions = (await conversionsOf(ctx, lines)).filter(({ in: came }) => came.length && came.every(({ row }) => there.has(row)));
    const brought = without ? broughtOfThese(read, conversions, first) : new Set<string>();
    if (brought.size) {
      without = { ...without!, rows: new Set([...without!.rows, ...brought]) };
      continue;
    }
    const valued = valueTogether({ items: new Map([...read].map(([item, own]) => [item, ownOf(own, first)])), conversions, first, from: asked.from!, open: asked.force.open }, JOINING);
    const missing = new Map((await rowsBy(ctx, 'erp_item_cost', 'item', items, ['item', 'missing_since'])).flatMap(({ item, missing_since }) => (missing_since ? [[item, dayText(missing_since)] as const] : [])));
    return { read, first, valued, ...missingOver(read, missing, valued, conversions, first) };
  }
};

/** These items and all that conversions join with them, worked out from a day on. Nothing is written. */
export const workedOut = async (ctx: Ctx, items: string[], asked: Asked) => {
  for (let [all, { reach }] = [items, asked]; ;) {
    const done = await workOutThese(ctx, all, { ...asked, reach });
    if (!('more' in done)) return done;
    [all, reach] = [[...all, ...done.more], done.first];
  }
};
/** Rule 130 of docs/stages/04/design.md: the average that an item has today without some goods (average.ts), also when conversions join it with others. In a ring that is what its lines into the ring leave of it. */
export const averageOver = async (ctx: Ctx, item: string, without: LeftOut, from: string | null, today: string, force: Force) => {
  try {
    return await averageWithout(ctx, item, without, from, today, force);
  } catch (error) {
    if (error !== JOINED) throw error;
  }
  const { valued, since, read } = await workedOut(ctx, [item], { from: from ?? (await firstDay(ctx, item)), force, without });
  const own = valued.get(item)!;
  const moved_today = read.get(item)!.moved.some(({ day }) => day >= today);
  return { average: (moved_today && own.beside_ring) || averageToday({ ...own, moved_today }), missing: since.has(item) };
};

/** Rule 364, *Costs missing*: `since` which day an item misses a cost, by itself or because a conversion brought it goods of one that does, and by the item the rows that were `brought` so. */
const missingOver = (read: Map<string, Read>, missing: Map<string, string>, valued: Map<string, Valued>, conversions: Conversion[], first: string) => {
  const since = new Map<string, string>();
  for (const item of read.keys()) {
    // Nothing new changes what is missing on a day before those that were worked out.
    const day = earliest([missing.get(item)! < first ? missing.get(item) : null, valued.get(item)!.missing_since]);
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
        brought.set(item, (brought.get(item) ?? new Set()).add(row));
        if (!(since.get(item)! <= conv.day)) since.set(item, conv.day);
        again = true;
      }
    }
  }
  return { since, brought };
};
