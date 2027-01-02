import type { AppFieldName, AppRecord, AppRecordWrite } from '@objectstack/spec/data';
import { counted, fromCoins, fromCounted, inCoins, sum } from '../amounts.js';
import type { Ctx } from '../context.js';
import { dayText, later } from '../days.js';
import { many } from '../pages.js';
import { valueDays, type Circles, type Moved, type Pool, type Valued, type Written } from './average-days.js';
import { circlesOf } from './circles.js';
import { withoutThese } from './left-out.js';
import { CONVERSION } from './lines-of-conversions.js';
import { FOR_ORDERS, ledgerBy, madeAround, ordersBehind, valueOf } from './order-making.js';
import { grouped, inParts, moment, numbersOf, pagesBy, rowsBy, sortedBy, textOf, writeAll } from './reading.js';
import { inForce } from './value-rows.js';

/** An item that something new was posted about. */
export interface ToValue {
  item: string;
  /** The first day on which something is new: every day from there on is worked out again. Null for the first valuation, which begins with the first movement. */
  from: string | null;
  organization_id: string | null | undefined;
  /** While the orders of its circle take turns: what those made that have not had theirs. The item is then valued once more after the last of them. */
  without?: LeftOut;
}
/** What the item costs in the end, for its row of `erp_item_cost`. The job writes `valued_through` itself. */
export type Figures = Pick<AppRecordWrite<'erp_item_cost'>, 'quantity' | 'unit' | 'value' | 'last_value' | 'last_quantity' | 'last_tells_cost' | 'cost_missing' | 'missing_since'>;
type LedgerRow = AppRecord<'erp_stock_ledger'>;
/** Goods that only change their place have no value. */
export const NOT_MOVED_WITHIN = { reason: { $ne: 'transfer' as const } };
/** What a line of these names: the line with which the goods had come or gone. */
const RETURNS = { erp_purchase_receipt: 'erp_purchase_receipt_line', erp_delivery: 'erp_delivery_line' } as const;
/** Whether it went back to a supplier or came back from a customer, or is the reversal of a delivery or a receipt, which moves goods the same way. */
const isReturn = ({ source_object, quantity }: LedgerRow) => source_object in RETURNS && Number(quantity) < 0 === (source_object === 'erp_purchase_receipt');
/** Rule 78: goods with these reasons, and those that a count found, are listed only when they came in at zero because there was nothing to take a cost from. What nobody knows a cost of is listed always. */
const TAKES_THE_AVERAGE = ['returned_by_customer', 'brought_back', 'found', 'count'];

/** An item with more rows of the stock ledger than this is worked out in parts, each with the days on which about so many of them are. test/costs/costing-room.ts makes it 2. */
const ROWS_AT_ONCE = 5_000;
export type Force = { currency: string; open: string };
type ItemCost = AppRecord<'erp_item_cost'>;
/** What a calculation of one item says when conversions join it with others on one of its days: joined.ts has to do it. Nothing else throws this. */
export const JOINED = { code: 'JOINED_BY_CONVERSIONS' };

/**
 * Brings the value rows of the kind *average* of one item to the state of rules 77 to 79 of docs/stages/03/design.md. It runs inside the transaction of that item, which holds its row of `erp_item_cost`. It also answers
 * `orders`: the work orders of whose documents the value has changed, so that they are worked out again.
 *
 * What is posted while it reads may be here by half: a movement without its prices, for example. Nothing is refused for that, because the next run values the item again and brings the rows to where they belong.
 *
 * An item with very many rows is read and worked out in parts, one after the other: first what is dated through a day, as if nothing were dated later, then from the next day on what is new since, as after a posting of that
 * day. Whatever changes an earlier day brings that day into its part again, so the parts give the rows that all of it at once would give. Where that are very many days, `valuePart` goes through them in stretches.
 *
 * ⛔ Not `without` something: what is left of that is not handed on. Then it is worked out once for every order that takes its turn, and only what the orders need of it is written: what else left is read a stretch at a time,
 * the lines of a day that nothing distinguishes are one row, and it keeps the value rows that it has (`together`). Only when the turns are over and an order still waits is what was `sold` written too. So the item has to be valued again from `first` on or from an earlier day, and until
 * then whoever asks what it was worth on a day has to begin there too.
 */
export const valueItem = async (ctx: Ctx, { item, from, organization_id, without }: ToValue): Promise<Figures & { orders: string[]; first: string | null }> => {
  const force = (await inForce(ctx, organization_id))!; // the job looks before
  let cost = (await ctx.api.object('erp_item_cost').findOne({ where: { item }, fields: ['id', 'unit', 'last_value', 'last_quantity', 'last_tells_cost', 'missing_since', 'organization_id'] }))!;
  const orders = new Set<string>();
  /** By a day that is still to come, the first day of which the circles are others from then on. */
  let turns = new Map<string, string>();
  let handed: How['handed'];
  for (let since = from; ;) {
    const ends = without ? undefined : await partEnds(ctx, item, since, force.open);
    const reach = [...turns].filter(([on]) => !ends || on <= ends).map(([, day]) => day).sort()[0];
    const { figures, first, last_known, changes, through } = await valuePart(ctx, { item, from: since, cost, force, through: ends, round: aroundItem, reach, without, handed }, orders);
    for (const { on, day } of changes) if (!(turns.get(on)! <= day)) turns.set(on, day);
    if (through) turns = new Map([...turns].filter(([on]) => on > through));
    // ⛔ Not simply the next day: goods that went back on the last day bring that day into every part, so a part of a day with nothing new could follow another one without end.
    const next = through && [...turns.keys(), ...(await firstDated(ctx, item, later(through, 1)))].sort()[0];
    if (!next) return { ...figures, orders: [...orders], first };
    cost = { ...cost, ...figures } as ItemCost;
    since = next;
    handed = { first: next, last_known };
  }
};
/** The first days from that one on of which something moved and of which something has a value. */
const firstDated = async (ctx: Ctx, item: string, since: string) => {
  const moved = await dayAt(ctx, item, since, 0);
  const [valued] = await ctx.api.object('erp_value_ledger').find({ where: { item, value_date: { $gte: since } }, orderBy: [{ field: 'value_date', order: 'asc' }], fields: ['value_date'], limit: 1 });
  return [...(moved ? [moved] : []), ...(valued ? [dayText(valued.value_date)] : [])];
};
/** Whether the item has more rows than are worked out at once. */
export const hasMany = async (ctx: Ctx, item: string) => (await dayAt(ctx, item, null, ROWS_AT_ONCE)) !== undefined;
/** The day of the row at that place, of those from a day on, in the order of their days. */
const dayAt = async (ctx: Ctx, item: string, since: string | null, place: number) => {
  const [row] = await ctx.api.object('erp_stock_ledger').find({ where: { item, ...NOT_MOVED_WITHIN, ...(since && { ledger_date: { $gte: since } }) }, orderBy: [{ field: 'ledger_date', order: 'asc' }], fields: ['ledger_date'], limit: 1, offset: place });
  return row && dayText(row.ledger_date);
};
/** The last day of a part, or nothing when it has all that is left. ⛔ None before the first open day: what is dated earlier has its value rows on that day (rule 73). */
const partEnds = async (ctx: Ctx, item: string, since: string | null, open: string) => {
  const day = await dayAt(ctx, item, since, ROWS_AT_ONCE);
  return day && day < open ? open : day;
};

/** Everything through a day, from a day on. */
interface Part extends How {
  cost: ItemCost;
}
type Worked = { figures: Figures; first: string | null; last_known: Pool | null; changes: Circles['changes']; through: string | undefined };
/**
 * Works a part out and writes it. A cost that is entered late can change every day since its goods came. When these have too many rows, the part ends with the first day on which anything is dated. Then each of the days before
 * is worked out for that one day only, and they are taken in stretches, one after the other: each begins with what was there at the end of the one before, and at what cost.
 */
const valuePart = async (ctx: Ctx, part: Part, orders: Set<string>): Promise<Worked> => {
  const { item, from, force, through, without } = part;
  const begun = await begin(ctx, part);
  const { first } = begun;
  const on = firstCounted(from, force);
  // Nothing before its first day is in it: then its rows are counted already.
  const last = without || (first === from && !through) ? undefined : await dayAt(ctx, item, first, ROWS_AT_ONCE);
  if (last === undefined || last >= on) {
    const worked = await workOutDays(ctx, part, begun, { first });
    if ('earlier' in worked) return valuePart(ctx, { ...part, reach: worked.earlier }, orders);
    return { ...(await write(ctx, part, worked, orders)), through };
  }
  if (through !== on) return valuePart(ctx, { ...part, through: on }, orders);
  let { cost } = part;
  const changes: Circles['changes'] = [];
  let written!: Awaited<ReturnType<typeof write>>;
  const earlier = await inStretches(ctx, part, begun, last, on, async (worked) => {
    written = await write(ctx, { ...part, cost }, worked, orders);
    changes.push(...written.changes);
    cost = { ...cost, ...written.figures } as ItemCost;
  });
  return earlier ? valuePart(ctx, { ...part, reach: earlier }, orders) : { ...written, changes, through };
};
/** Works these days out one stretch after the other, the first of them through `last` and the last through `on`, or says from which earlier day on it has to be. */
const inStretches = async (ctx: Ctx, how: How, begun: Begun, last: string, on: string, take: (worked: WorkedOut) => unknown): Promise<string | undefined> => {
  const { first } = begun;
  // What takes something back or brings it back, of all these days: how much of a row is undone counts on its own day.
  await nameReturns(ctx, begun.read(await begun.links(first, null)), begun.returns, begun.ledger);
  // And what a reversal takes back, wherever that came in: it goes back at what it came in at (rule 77). ⛔ Not left to `begin`, which looks for it only where something is new: a first valuation has no such day.
  await rowsOfLedger(ctx, [...begun.ledger.values()].filter((row) => Number(row.quantity) < 0).map(({ reverses }) => reverses), begun.ledger);
  for (let days: Days = { first, last }; ;) {
    const worked = await workOutDays(ctx, how, copyOf(begun, ctx, how), days);
    if ('earlier' in worked) return worked.earlier;
    await take(worked);
    if (days.last === on) return;
    const next = later(days.last!, 1);
    const ends = await dayAt(ctx, how.item, next, ROWS_AT_ONCE);
    const { closing, last_known, gone } = worked.valued;
    days = { first: next, last: ends && ends < on ? ends : on, before: { opening: closing, last_known, gone: new Map([...(days.before?.gone ?? []), ...gone]) } };
  }
};
/** Writes what was worked out, and adds the work orders of whose documents the value has changed to `orders`. `over_conversions`: since which day the item misses a cost, when those of other items count too (rule 364 of docs/stages/07/design.md). */
export const write = async (ctx: Ctx, { item, cost, force, through, without }: Pick<Part, 'item' | 'cost' | 'force' | 'through' | 'without'>, { ledger, rows, first, last, valued, made_for, changes }: WorkedOut, orders: Set<string>, over_conversions?: string | null) => {
  const days = dated(first, last ?? through);
  const posted_at = textOf();
  for (const some of inParts(valued.added, 100))
    await ctx.api.object('erp_value_ledger').insert(some.map(({ row, day, kind, quantity, amount }) => ({ ...valueOf(ledger.get(row)!), value_date: day, quantity: fromCounted(quantity), amount: fromCoins(amount, force.currency), kind, expected: false, posted_at })));

  // Nothing new changes what is missing on a day before those that were worked out.
  const still = cost.missing_since && first !== null && dayText(cost.missing_since) < first ? dayText(cost.missing_since) : null;
  const missing_since = over_conversions === undefined ? still ?? valued.missing_since : over_conversions;
  // While something is left out the list stays as it was: what is not on it yet brings the next run back to the day on which it came.
  if (!without) await listMissing(ctx, cost, item, days, valued.missing.map(({ row, quantity }) => ({ row: ledger.get(row)!, quantity: fromCounted(quantity) })));
  await listLeft(ctx, item, days, valued.circled.map((some) => ({ ...some, row: ledger.get(some.row)!, work_order: made_for.get(some.row)!.split(' ')[0] })), valued.added.filter(({ kind }) => kind === 'taken_off').map(({ row, day, amount }) => ({ row: ledger.get(row)!, day, amount: -amount })), force.currency);
  const { closing, last_known } = valued;
  // Goods that only changed their place are news on a day on which nothing has a value: what was known stays.
  const known = !rows.some(isIn({ first, last }))
    ? { last_value: cost.last_value, last_quantity: cost.last_quantity, last_tells_cost: cost.last_tells_cost ?? true }
    : { last_value: last_known && fromCoins(last_known.amount, force.currency), last_quantity: last_known && fromCounted(last_known.quantity), last_tells_cost: !last_known?.tells_none };
  const figures: Figures = { quantity: fromCounted(closing.quantity), unit: rows.at(-1)?.unit ?? cost.unit, value: fromCoins(closing.amount, force.currency), ...known, cost_missing: missing_since !== null, missing_since };
  for (const order of (await ordersBehind(ctx, valued.added.map(({ row }) => ledger.get(row)!).filter(isForOrder))).values()) orders.add(order);
  return { figures, first, last_known, changes };
};
/** The first day on which anything can be dated that is worked out from that day on (rule 73). */
const firstCounted = (from: string | null, { open }: Force) => (from === null || from < open ? open : from);
/** Whether a row is of these days. */
const isIn = ({ first, last }: Pick<Days, 'first' | 'last'>) => (row: LedgerRow) => (first === null || dayText(row.ledger_date) >= first) && !(last && dayText(row.ledger_date) > last);
/** The condition for a date from a day on and through another one, where there are such. */
const dated = (from: string | null, through: string | undefined) => (from === null && !through ? undefined : { ...(from !== null && { $gte: from }), ...(through && { $lte: through }) });

/** What an average is worked out without: rows of the stock ledger, as if they were not there, and what others have as the cost of a report. */
export interface LeftOut {
  rows: Set<string>;
  costs: Set<string>;
  /** Whether what was sold gets its value too: once in a run, when its orders have had their turns. */
  sold?: boolean;
}
export interface WorkedOut {
  ledger: Map<string, LedgerRow>;
  /** The last day on which something moved, of those that were worked out. */
  last_day: string | null;
  rows: LedgerRow[];
  first: string | null;
  last: string | undefined;
  valued: Valued;
  made_for: Map<string, string>;
  /** What circles change from a day on that is later than the one asked for. */
  changes: Circles['changes'];
}
/**
 * What an item costs, worked out from what is stored. `from` as in `ToValue`. With `through` from what is dated through that day: so a report says what a day looked like then, and what was posted later about it
 * is in it, but nothing that is dated later. `reach`: from this day on, when that is earlier. `round` finds the circles of rule 133 of docs/stages/04/design.md: whoever leaves it out gets another average on a day on which work orders took the item round.
 */
const workOutItem = async (ctx: Ctx, how: How): Promise<WorkedOut> => {
  const begun = await begin(ctx, how);
  const worked = await workOutDays(ctx, how, begun, { first: begun.first });
  return 'earlier' in worked ? workOutItem(ctx, { ...how, reach: worked.earlier }) : worked;
};
export interface How {
  item: string;
  from: string | null;
  force: Force;
  through?: string;
  round?: typeof aroundItem;
  without?: LeftOut;
  reach?: string;
  /** The last known cost at the end of the part before, when this one begins on that day and nothing in it changes an earlier one. */
  handed?: { first: string; last_known: Pool | null };
  /** Whether it is read for a calculation of several items at once. */
  joined?: boolean;
}
/** What was read, and from which day on the item has to be worked out. */
interface Begun {
  ledger: Map<string, LedgerRow>;
  absent: Map<string, LedgerRow>;
  returns: Map<string, string>;
  first: string | null;
  before: StockBefore | null;
  /** Those of these rows that are not read yet. */
  read(rows: LedgerRow[]): LedgerRow[];
  /** Everything from a day on and before another one, or through the day asked for. */
  between(since: string | null, before: string | null, where?: object): Promise<LedgerRow[]>;
  /** Of that, what undoes another movement, or can. */
  links(since: string | null, before: string | null): Promise<LedgerRow[]>;
}
/** The days that are worked out. Those after the first stretch know what there was `before`, which is stored for no single day. */
interface Days {
  first: string | null;
  last?: string;
  before?: { opening: Pool; last_known: Pool | null; gone: Map<string, Pool> };
}
const reading = (ctx: Ctx, { item, through, without }: How, ledger: Begun['ledger'], absent: Begun['absent']): Pick<Begun, 'read' | 'between' | 'links'> => {
  const between: Begun['between'] = (since, before, where = {}) =>
    ledgerBy(ctx, 'item', [item], { ...NOT_MOVED_WITHIN, ...where, ...((since ?? before ?? through) && { ledger_date: { ...(since && { $gte: since }), ...(before ? { $lt: before } : through && { $lte: through }) } }) });
  return {
    between,
    links: (since, before) => between(since, before, { $or: [{ reverses: { $ne: null } }, { source_object: 'erp_purchase_receipt', quantity: { $lt: 0 } }, { source_object: 'erp_delivery', quantity: { $gt: 0 } }] }),
    read(rows) {
      for (const row of rows) if (without?.rows.has(row.id)) absent.set(row.id, row);
      return rows.filter(({ id }) => !ledger.has(id) && !absent.has(id)).map((row) => (ledger.set(row.id, row), row));
    },
  };
};
const copyOf = ({ ledger, returns, ...begun }: Begun, ctx: Ctx, how: How): Begun => {
  const own = new Map(ledger);
  return { ...begun, ...reading(ctx, how, own, begun.absent), ledger: own, returns: new Map(returns) };
};
/** Finds the first day that something new changes, and reads what it takes for that: of the days before, only what undoes something. */
export const begin = async (ctx: Ctx, how: How): Promise<Begun> => {
  const { item, from, force, through, reach } = how;
  const coins = (amount: unknown) => inCoins(amount, force.currency);
  const ledger = new Map<string, LedgerRow>();
  const absent = new Map<string, LedgerRow>();
  const reads = reading(ctx, how, ledger, absent);
  const { read, links } = reads;
  /** By the id of a ledger row, the one with which its goods had come or gone, if a return says so. */
  const returns = new Map<string, string>();
  let first = from;
  const reaches = (day: unknown) => { if (first !== null && dayText(day) < first) first = dayText(day); };
  if (reach) reaches(reach);
  let before: StockBefore | null = null;
  if (from !== null) {
    // What is new, and the days that it changes.
    const fresh = read(await links(from, null));
    await nameReturns(ctx, fresh, returns, ledger);
    const undone = await rowsOfLedger(ctx, fresh.map(({ reverses }) => reverses), ledger);
    await nameReturns(ctx, undone, returns, ledger);
    // A return to a supplier changes the day on which the goods came, and a reversal the day of what it takes back. What only comes back changes no day before its own.
    for (const row of [...fresh, ...undone]) if (Number(row.quantity) < 0 && returns.has(row.id)) reaches(ledger.get(returns.get(row.id)!)!.ledger_date);
    for (const row of undone) if (Number(row.quantity) > 0) reaches(row.ledger_date);
    // ⛔ Of every kind, those that the job wrote too: what it valued after the accounts were closed for its day is dated on the first open day, and `standing` counts only what is dated earlier than `from`.
    const [priced] = await ctx.api.object('erp_value_ledger').aggregate({
      where: { item, value_date: { $gte: from, ...(through && { $lte: through }) } }, aggregations: [{ function: 'min', field: 'ledger_date', alias: 'earliest' }],
    });
    if (priced?.earliest) reaches(priced.earliest);
    // What had left for a work order and is reversed counts for nothing in what came back from the order since.
    const taken = undone.filter((row) => Number(row.quantity) < 0 && isForOrder(row));
    if (taken.length) {
      const orders = await ordersOf(ctx, item, taken, 'all');
      for (const row of taken) for (const other of orders.rows) if (orders.of.get(other.id) === orders.of.get(row.id) && cameBack(other) && dayText(other.ledger_date) >= dayText(row.ledger_date)) reaches(other.ledger_date);
    }
    // Each step begins earlier than the one before.
    for (let since = from, earlier: string | null = first; earlier; earlier = (await goneWithoutCost(ctx, first!, returns, ledger, through)) ?? leftWithReturns(before!) ?? (await toldNothing(ctx, item, first!, from, before!, returns, ledger, coins, through))) {
      reaches(earlier);
      if (first! < since) await nameReturns(ctx, read(await links(first, since)), returns, ledger);
      since = first!;
      before = await stockBefore(ctx, item, since);
    }
  }
  return { ...reads, ledger, absent, returns, first, before };
};
/** Works out these days, or says from which earlier day on it has to be. */
const workOutDays = async (ctx: Ctx, how: How, begun: Begun, days: Days): Promise<WorkedOut | { earlier: string }> => {
  const { from, force, through } = how;
  const { first, last } = days;
  const read = await readDays(ctx, how, begun, days);
  if ('earlier' in read) return { earlier: read.earlier! };
  const { ledger, rows, moved, absent, written, opening, last_known, circles, made_for, each, later_changes } = read;
  const moves = withoutThese(moved, absent, first ?? '', opening.quantity);
  const there = new Set(moves.map(({ id }) => id));
  const valued = valueDays({
    rows: moves, written: written.filter(({ row }) => there.has(row)), first: first ?? '', ...(last && { last }), ...(days.before && { gone: days.before.gone }), opening, last_known, from: from ?? '', open: force.open, circles,
  });
  if (each.size) valued.added = valued.added.filter(({ row }) => !each.has(row));
  return { ledger, rows, first, last, valued, made_for, last_day: moves.at(-1)?.day ?? null, changes: later_changes };
};
export interface Read extends Omit<WorkedOut, 'valued' | 'last_day' | 'changes'> {
  /** What moved, what is left out of it, and what is written about it. */
  moved: Moved[];
  absent: { day: string; quantity: bigint }[];
  written: Written[];
  opening: Pool;
  last_known: Pool | null;
  each: Map<string, bigint[]>;
  circles: Circles | undefined;
  /** What circles change from a day on that is later than the one asked for. */
  later_changes: Circles['changes'];
}
/** What is stored about the item on these days, ready to be worked out. Or from which earlier day on it has to be. */
export const readDays = async (ctx: Ctx, { item, from, force, through, round, without, handed, joined }: How, { ledger, absent, returns, before, read, between, links }: Begun, days: Days): Promise<Read | { earlier: string }> => {
  const { first, last } = days;
  const none: Awaited<ReturnType<typeof aroundItem>> = { orders: [], circles: undefined };
  const coins = (amount: unknown) => inCoins(amount, force.currency);
  /** By the id of a ledger row, the work order and the batch, for orders from which something came back. */
  const made_for = new Map<string, string>();
  const apart = without && !without.sold && !joined;
  const each = apart ? await together(ctx, item, first, { ledger, returns, read, between, links }) : new Map<string, bigint[]>();
  if (!apart) await nameReturns(ctx, read(await between(first, last ? later(last, 1) : null)), returns, ledger);

  // Goods that came back to where the days worked out begin after they had left: with them all that came back of the same.
  const inside = isIn(days);
  const left = [...ledger.values()].filter((row) => Number(row.quantity) > 0 && inside(row)).flatMap((row) => [...(row.reverses ? [row.reverses] : []), ...(returns.has(row.id) ? [returns.get(row.id)!] : [])]);
  const outside = (await rowsOfLedger(ctx, left, ledger)).concat([...ledger.values()].filter((row) => left.includes(row.id) && !inside(row)));
  await nameReturns(ctx, outside, returns, ledger);
  // What came back from a work order takes its value from everything that had left for that order.
  const around = (await round?.(ctx, item, [...ledger.values()].filter(inside), without)) ?? none;
  const orders = await ordersOf(ctx, item, [...ledger.values()].filter(inside), 'returned', around.orders);
  read(orders.rows);
  for (const [row, order] of orders.of) made_for.set(row, order);
  await othersBack(ctx, [...new Set(outside)].filter((row) => Number(row.quantity) < 0), returns, ledger, read);

  // What came back later than the day asked for was read with what came back before.
  if (through) for (const { id, ledger_date } of [...ledger.values()]) if (dayText(ledger_date) > through) ledger.delete(id);
  // ⛔ Only of what was read above: a posting that is done by now, and was not then, has value rows for goods that are not here.
  const written = (await writtenOf(ctx, apart ? null : item, days, through, joined ? '' : firstCounted(from, force), [...ledger.values()].filter((row) => (apart ? !each.has(row.id) : !inside(row))).map(({ id }) => id), coins)).filter(({ row }) => ledger.has(row))
    .filter(({ row, kind }) => !(without?.costs.has(row) && kind !== 'average' && kind !== 'taken_off'));
  const rows = inOrder([...ledger.values()]);
  if (!joined && rows.some((row) => row.source_object === CONVERSION && inside(row))) throw JOINED;
  let { opening, last_known } = days.before ?? (first === null ? { opening: { quantity: 0n, amount: 0n }, last_known: null } : await standing(ctx, item, first, from!, before!, coins, through));
  // The last known cost is the average of the day before that has one, and only that day knows it: where work orders in a circle can take what there was, and where nothing else is there.
  // The same in a ring of conversions, which can be an empty one (rule 365 of docs/stages/07/design.md).
  const start = rows.find(inside)?.ledger_date;
  const begins = start && rows.filter((row) => dayText(row.ledger_date) === dayText(start));
  if (!days.before && opening.quantity > 0n && (begins ? mayBeInARing(begins) || around.circles?.changes.some(({ day }) => day === dayText(start)) : without)) {
    if (handed?.first === first) ({ last_known } = handed!);
    // ⛔ Each time as many days further back as it has gone so far: orders can take an item round on every day of a year, and then no day of that year can be the first.
    else return { earlier: [(await lastMoved(ctx, item, first!))!, later(first!, (Date.parse(first!) - Date.parse(from!)) / 86_400_000)].sort()[0] };
  }
  const moved = rows.map((row): Moved => ({
    id: row.id, day: dayText(row.ledger_date), quantity: counted(row.quantity), each: each.get(row.id), reverses: row.reverses ?? null, returns: returns.get(row.id) ?? null, made_for: made_for.get(row.id), for_order: Number(row.quantity) < 0 && !row.reverses && isForOrder(row),
    listed: isMade(row) ? 'never' : TAKES_THE_AVERAGE.includes(row.reason) ? 'when_nothing_there' : 'always',
  }));
  const changes = around.circles?.changes ?? [];
  const yet = (on: string) => !through || on <= through;
  return {
    ledger, rows, first, last, moved, absent: [...absent.values()].map((row) => ({ day: dayText(row.ledger_date), quantity: counted(row.quantity) })), written, opening, last_known, made_for, each,
    circles: around.circles && { ...around.circles, changes: changes.filter(({ on }) => yet(on)) }, later_changes: changes.filter(({ on }) => !yet(on)),
  };
};
/**
 * Reads everything from a day on, a stretch at a time. What left without anything that names it or that it names, as a sale does of which nothing came back, is read once and is one row with what follows it on its day: an item
 * can be sold very often, and only what is made of it or comes back needs its own line. Answers how much left on each line, by the id of the first of them. Each still gets its own share, so no amount changes by it.
 */
const together = async (ctx: Ctx, item: string, first: string | null, { ledger, returns, read, between, links }: Pick<Begun, 'ledger' | 'returns' | 'read' | 'between' | 'links'>) => {
  const began = Date.now();
  await nameReturns(ctx, read(await links(first, null)), returns, ledger);
  await rowsOfLedger(ctx, [...ledger.values()].map(({ reverses }) => reverses), ledger);
  // ⛔ After what undoes something was read, or a return posted in between would be known and its sale still be in a row with others. And before the rest is read: what is posted from now on makes the next turn read it all anew.
  const count = await ctx.api.object('erp_stock_ledger').count({ where: { item } });
  let known = readBefore.get(item);
  if (known?.count !== count || (known.first ?? '') > (first ?? '')) {
    known = { first, count, rows: [], each: new Map() };
    for (let since = first; ;) {
      const ends = await dayAt(ctx, item, since, ROWS_AT_ONCE);
      let lines: bigint[] | undefined;
      let day: string | undefined;
      for (const row of inOrder(await between(since, ends ? later(ends, 1) : null))) {
        // Posted since what undoes something was read. ⛔ Nobody knows what it brings back, so this turn is worked out as before it, and the next one reads it all anew. And without all that was posted since, which can take what it brought.
        if (!ledger.has(row.id) && (row.reverses || isReturn(row) || moment(row.posted_at) > began)) {
          known.count = -1;
          continue;
        }
        const alone = Number(row.quantity) > 0 || ledger.has(row.id) || isForOrder(row);
        if (alone || !lines || day !== dayText(row.ledger_date)) {
          known.rows.push(row);
          lines = alone ? undefined : [];
          if (lines) known.each.set(row.id, lines);
          day = dayText(row.ledger_date);
        }
        lines?.push(-counted(row.quantity));
      }
      if (!ends) break;
      since = later(ends, 1);
    }
    for (const row of known.rows) row.quantity = -fromCounted(sum(known.each.get(row.id) ?? [-counted(row.quantity)]));
    readBefore.set(item, known);
    if ([...readBefore.values()].flatMap(({ rows }) => rows).length > ROWS_AT_ONCE) readBefore.clear();
  }
  read(known.rows.filter((row) => dayText(row.ledger_date) >= (first ?? '')));
  return known.each;
};
/** What `together` read of these items in this run: with the next order's turn it is asked for again, and is the same unless something was posted. Never more than a few thousand rows of all of them. */
const readBefore = new Map<string, { first: string | null; count: number; rows: LedgerRow[]; each: Map<string, bigint[]> }>();
/** In the order in which rule 77 of docs/stages/03/design.md shares. */
const inOrder = (rows: LedgerRow[]) => sortedBy(rows, (row) => dayText(row.ledger_date), (row) => moment(row.posted_at), (row) => row.source_document_number, (row) => Number(row.source_line_number), (row) => row.id);

/**
 * Rule 130 of docs/stages/04/design.md: the average that an item has today as if these reports were not there, or its last known one. `rows`: what they made, by row of the stock ledger. `costs`: rows of reports that are
 * reversed and still have the cost that their order takes back. `from`: the first day of all of them, or the one from which the item was valued without them. It writes nothing.
 */
export const averageWithout = async (ctx: Ctx, item: string, left_out: LeftOut, from: string | null, today: string, force: Force) => {
  const { first, valued, last_day } = await workOutItem(ctx, { item, from, force, round: aroundItem, without: left_out });
  const cost = await ctx.api.object('erp_item_cost').findOne({ where: { item }, fields: ['missing_since'] });
  // What is missing before the days that were worked out stays. *Cost Missing* of the item itself can still say what a run before it was valued.
  return { average: averageToday({ ...valued, moved_today: last_day !== null && last_day >= today }), missing: valued.missing.length > 0 || Boolean(cost?.missing_since && first && dayText(cost.missing_since) < first) };
};

/** Rule 77 on a day on which nothing moves too: what there is, at what it is worth. The average of a day on which something moved is the last known one by then. */
export const averageToday = ({ closing, last_known, moved_today }: { closing: Pool; last_known: Pool | null; moved_today: boolean }) => (!moved_today && closing.quantity > 0n ? closing : last_known);

/**
 * What of these receipts had no cost on a day, and at how much it came in: rule 89 has it under *received, not billed*. By the row of the stock ledger. `from`: the first day on which one of them came. The days from there on are
 * worked out in stretches, each as it was at the end of that day: an item can have moved very often since. Where conversions join it with others, without-cost.ts does it.
 */
export const withoutCostAlone = async (ctx: Ctx, item: string, from: string, through: string, force: Force) => {
  for (let reach = from; ;) {
    const how: How = { item, from: through, force, through, round: aroundOn(through), reach };
    const begun = await begin(ctx, how);
    const ends = await dayAt(ctx, item, begun.first, ROWS_AT_ONCE);
    const missing = new Map<string, Valued['missing'][number]>();
    const earlier = await inStretches(ctx, how, begun, ends && ends < through ? ends : through, through, ({ valued }) => { for (const some of valued.missing) missing.set(some.row, some); });
    if (!earlier) return missing;
    reach = earlier;
  }
};
/** ⛔ The circles as they were on that day. A day that is closed by now is worked out as on the first open day (rule 73), and a report that was reversed after the day asked for took the item round until then. */
export const aroundOn = (through: string): typeof aroundItem => async (...asked) => {
  const around = await aroundItem(...asked);
  const { circles } = around;
  return circles ? { ...around, circles: { ...circles, of: (day, on) => circles.of(day, on > through ? through : on) } } : around;
};

/** Rule 133 of docs/stages/04/design.md: the orders that can take the item round on a day on which some of it was made and some used for work orders. */
export const aroundItem = async (ctx: Ctx, item: string, rows: LedgerRow[], without?: LeftOut) => {
  const used = new Set(rows.filter((row) => Number(row.quantity) < 0 && !row.reverses && isForOrder(row)).map((row) => dayText(row.ledger_date)));
  const both = new Set(rows.filter((row) => isMade(row) || isConverted(row, 1)).map((row) => dayText(row.ledger_date)).filter((day) => used.has(day)));
  const all = both.size ? await madeAround(ctx, item, both) : [];
  const around = without ? all.map((order) => ({ ...order, made: order.made.filter(({ row }) => !without.rows.has(row)) })) : all;
  const circles = around.some((order) => order.used.some((some) => some.item === item && both.has(some.day))) ? circlesOf(around, item) : undefined;
  return { orders: circles ? around.filter(({ conversion }) => !conversion).map(({ id }) => id) : [], circles };
};
/** What a conversion brought in, or took out. */
const isConverted = (row: OfADay, side: 1 | -1) => row.source_object === CONVERSION && !row.reverses && Math.sign(Number(row.quantity)) === side;
/** Rule 365 of docs/stages/07/design.md: an item of a ring is converted and comes from a conversion on the same day. An empty ring leaves no average, and whether it was empty only the items of the ring know together. */
export const mayBeInARing = (day: OfADay[]) => day.some((row) => isConverted(row, 1)) && day.some((row) => isConverted(row, -1));
type OfADay = Pick<LedgerRow, 'quantity' | 'reason' | 'reverses' | 'source_object'>;
/** What a report of a work order brought in: rules 130 and 131 of docs/stages/04/design.md give it a cost. */
const isMade = (row: OfADay) => row.reason === 'made' && row.source_object === 'erp_production_report' && !row.reverses;

type Loss = AppRecordWrite<'erp_production_loss'>;
/** Brings the losses that the item leaves on the days that were worked out to what they are now: what went out at nothing, and what was taken off. */
const listLeft = async (ctx: Ctx, item: string, days: ReturnType<typeof dated>, circled: { row: LedgerRow; work_order: string; free: bigint }[], off: { row: LedgerRow; day: string; amount: bigint }[], currency: string) => {
  const Losses = ctx.api.object('erp_production_loss');
  const key = ({ kind, stock_ledger }: Pick<Loss, 'kind' | 'stock_ledger'>) => `${kind} ${stock_ledger}`;
  const there = new Map((await rowsBy(ctx, 'erp_production_loss', 'item', [item], ['kind', 'stock_ledger', 'quantity', 'amount'], { kind: 'at_no_cost', ...(days && { loss_date: days }) })).map((row) => [key(row), row]));
  const orders = await numbersOf(ctx, circled.map(({ work_order }) => work_order));
  const added: Loss[] = [];
  for (const { row, work_order, free } of circled) {
    const { id: stock_ledger, ledger_date, unit, source_object, source_record, source_document_number } = row;
    const own = { loss_date: dayText(ledger_date), work_order, order_number: orders.get(work_order)!, item, unit, stock_ledger, source_object, source_record, source_document_number };
    if (free) added.push({ ...own, kind: 'at_no_cost', quantity: fromCounted(free), amount: 0 });
  }
  const missing = added.filter((loss) => {
    const row = there.get(key(loss));
    if (!row || Number(row.amount) !== loss.amount || Number(row.quantity ?? 0) !== (loss.quantity ?? 0)) return true;
    there.delete(key(loss));
    return false;
  });
  await writeAll(ctx, 'erp_production_loss', [...there.values()], null);
  for (const some of inParts(missing, 100)) await Losses.insert(some);
  // What was taken off, and what of it came back, each on the day of its value row: the list of an earlier day keeps what it said (rule 73).
  const documents = await ordersBehind(ctx, off.map(({ row }) => row));
  const numbers = await numbersOf(ctx, documents.values());
  const known = new Map((await rowsBy(ctx, 'erp_production_loss', 'stock_ledger', off.map(({ row }) => row.id), ['stock_ledger', 'loss_date', 'amount'], { kind: 'taken_off' })).map((line) => [`${line.stock_ledger} ${dayText(line.loss_date)}`, line]));
  for (const { row, day, amount } of off) {
    const line = known.get(`${row.id} ${day}`);
    const total = inCoins(line?.amount ?? 0, currency) + amount;
    if (line) await (total ? Losses.update({ amount: fromCoins(total, currency) }, many({ id: line.id })) : Losses.delete(many({ id: line.id })));
    else {
      const work_order = documents.get(row.source_record)!;
      await Losses.insert({ loss_date: day, work_order, order_number: numbers.get(work_order)!, item, unit: row.unit, stock_ledger: row.id, kind: 'taken_off', quantity: null, amount: fromCoins(total, currency), source_object: row.source_object, source_record: row.source_record, source_document_number: row.source_document_number });
    }
  }
};

type Listed = AppRecordWrite<'erp_goods_without_cost'>;
/** Brings the rows of `erp_goods_without_cost` of the days that were worked out to what is missing on them now. */
const listMissing = async (ctx: Ctx, { id: item_cost, organization_id }: AppRecord<'erp_item_cost'>, item: string, days: ReturnType<typeof dated>, missing: { row: LedgerRow; quantity: number }[]) => {
  const Goods = ctx.api.object('erp_goods_without_cost');
  const listed = new Map((await rowsBy(ctx, 'erp_goods_without_cost', 'item_cost', [item_cost], ['stock_ledger', 'quantity'], days ? { ledger_date: days } : {})).map((row) => [row.stock_ledger, row]));
  const added: Listed[] = [];
  for (const { row, quantity } of missing) {
    const there = listed.get(row.id);
    listed.delete(row.id);
    const { ledger_date, unit, source_object, source_record, source_line_number, source_document_number } = row;
    if (!there) added.push({ item_cost, item, stock_ledger: row.id, ledger_date: dayText(ledger_date), quantity, unit, source_object, source_record, source_line_number, source_document_number, reason: row.reason as Listed['reason'], ...(organization_id && { organization_id }) });
    else if (Number(there.quantity) !== quantity) await Goods.update({ quantity }, many({ id: there.id, item }));
  }
  await writeAll(ctx, 'erp_goods_without_cost', [...listed.values()], null, { item });
  for (const some of inParts(added, 100)) await Goods.insert(some);
};

/** Those of these rows that are not read yet. */
const rowsOfLedger = async (ctx: Ctx, ids: (string | null | undefined)[], ledger: Map<string, LedgerRow>) => {
  const rows = await ledgerBy(ctx, 'id', ids.filter((id): id is string => id != null && !ledger.has(id)));
  for (const row of rows) ledger.set(row.id, row);
  return rows;
};

/** Finds the row that a return names: what a supplier gets back by a return, and what a customer brings back. */
export const nameReturns = async (ctx: Ctx, rows: LedgerRow[], returns: Map<string, string>, ledger: Map<string, LedgerRow>) => {
  for (const [object, lines] of Object.entries(RETURNS)) {
    const back = rows.filter((row) => row.source_object === object && !row.reverses && !returns.has(row.id) && isReturn(row));
    if (!back.length) continue;
    const named = new Map((await rowsBy(ctx, lines, 'id', back.map(({ source_line }) => source_line), ['returned_line'])).flatMap(({ id, returned_line }) => (returned_line ? [[id, returned_line] as const] : [])));
    const from = new Map((await ledgerBy(ctx, 'source_line', named.values(), { source_object: object, reverses: null })).map((row) => [row.source_line, row]));
    for (const row of back) {
      const origin = from.get(named.get(row.source_line) ?? '');
      if (!origin) continue;
      returns.set(row.id, origin.id);
      if (!ledger.has(origin.id)) ledger.set(origin.id, origin);
    }
  }
};

/** What leaves for a work order: what is issued, and what a report takes. What a report made has such a document too. */
const isForOrder = (row: Pick<LedgerRow, 'source_object'>) => FOR_ORDERS.some((object) => object === row.source_object);
/**
 * Rule 129 of docs/stages/04/design.md: everything of the item that left for the work orders of these rows and came back from them, and by its id the order and the batch. A reversal is
 * among the rows and has no order: it counts through what it reverses. `returned`: only of the orders to which a return among these rows belongs, and of `also`.
 */
const ordersOf = async (ctx: Ctx, item: string, rows: LedgerRow[], which: 'all' | 'returned', also: string[] = []) => {
  const found = { rows: [] as LedgerRow[], of: new Map<string, string>() };
  const some = rows.filter((row) => isForOrder(row) && (which === 'all' || cameBack(row)));
  const orders = new Set([...also, ...(await ordersBehind(ctx, some)).values()]);
  if (!orders.size) return found;
  for (const object of FOR_ORDERS) {
    const order = new Map((await rowsBy(ctx, object, 'work_order', orders, ['work_order'])).map((document) => [document.id, document.work_order]));
    // ⛔ Not what a report made: that may be the same item, when pieces are worked on again.
    for (const row of await ledgerBy(ctx, 'source_record', order.keys(), { item, source_object: object })) {
      if (!row.reverses && Number(row.quantity) > 0 && !cameBack(row)) continue;
      found.rows.push(row);
      if (!row.reverses) found.of.set(row.id, `${order.get(row.source_record)} ${row.batch ?? ''}`);
    }
  }
  return found;
};
const cameBack = (row: OfADay) => row.source_object === 'erp_material_issue' && Number(row.quantity) > 0 && !row.reverses;

/** Everything that brought these goods back, and whether that was taken back in turn. */
const othersBack = async (ctx: Ctx, left: LedgerRow[], returns: Map<string, string>, ledger: Map<string, LedgerRow>, read: (rows: LedgerRow[]) => LedgerRow[]) => {
  if (!left.length) return;
  const back = read(await ledgerBy(ctx, 'reverses', left.map(({ id }) => id)));
  const delivered = left.filter((row) => row.source_object === 'erp_delivery');
  if (delivered.length) {
    const lines = await rowsBy(ctx, 'erp_delivery_line', 'returned_line', delivered.map(({ source_line }) => source_line), ['returned_line']);
    const rows = await ledgerBy(ctx, 'source_line', lines.map(({ id }) => id), { source_object: 'erp_delivery', reverses: null });
    back.push(...read(rows));
    await nameReturns(ctx, rows, returns, ledger);
  }
  read(await ledgerBy(ctx, 'reverses', back.map(({ id }) => id)));
};

/**
 * Of goods that went back on the days from `first` on and had come in before: everything that went back of the same. Answers the first day on which some of them came of which others stayed without a cost, or null. The
 * ledger has the value of both as one, so that day has to be worked out again. Of the rest it says at what the goods came in that went back.
 */
const goneWithoutCost = async (ctx: Ctx, first: string, returns: Map<string, string>, ledger: Map<string, LedgerRow>, through?: string) => {
  const before = (row: LedgerRow) => dayText(row.ledger_date) < first;
  const back = [...ledger.values()].filter((row) => Number(row.quantity) < 0 && !before(row));
  await rowsOfLedger(ctx, back.map(({ reverses }) => reverses), ledger);
  const came = [...new Set(back.flatMap((row) => ledger.get(returns.get(row.id) ?? '') ?? []))].filter(before);
  if (!came.length) return null;
  const lines = await rowsBy(ctx, 'erp_purchase_receipt_line', 'returned_line', came.map(({ source_line }) => source_line), []);
  const rows = await ledgerBy(ctx, 'source_line', lines.map(({ id }) => id), { source_object: 'erp_purchase_receipt', reverses: null });
  for (const row of rows) if (!ledger.has(row.id)) ledger.set(row.id, row);
  await nameReturns(ctx, rows, returns, ledger);
  const counts = (row: { ledger_date: unknown }) => !through || dayText(row.ledger_date) <= through;
  const undone = new Set((await ledgerBy(ctx, 'reverses', [...came, ...rows].map(({ id }) => id))).map((row) => (ledger.has(row.id) || ledger.set(row.id, row), row)).filter(counts).map(({ reverses }) => reverses));
  const averaged = grouped(await rowsBy(ctx, 'erp_value_ledger', 'stock_ledger', came.map(({ id }) => id), ['stock_ledger', 'quantity'], { kind: 'average', ...(through && { value_date: { $lte: through } }) }), (row) => row.stock_ledger);
  const total = (some: { quantity?: unknown }[] = []) => some.reduce((all, { quantity }) => all + counted(quantity), 0n);
  const mixed = came.filter(({ id, ledger_date }) => {
    const went = rows.filter((row) => returns.get(row.id) === id && !undone.has(row.id) && counts(row));
    // In a ring, what went back on the day it came is worth something else than what goes back later (rule 365 of docs/stages/07/design.md).
    const at_once = went.filter((row) => dayText(row.ledger_date) === dayText(ledger_date)).length;
    return !undone.has(id) && (total(averaged.get(id)) !== -total(went) || (at_once > 0 && at_once < went.length));
  });
  return mixed.map((row) => dayText(row.ledger_date)).sort()[0] ?? null;
};

/** The value rows of what moved from `first` on, or of nothing without an item, and of these rows from before it, that are dated through a day. Those of one row, day and kind are added up, and of all days before `settled`, which count as one. */
const writtenOf = async (ctx: Ctx, item: string | null, { first, last }: Pick<Days, 'first' | 'last'>, through: string | undefined, settled: string, outside: string[], coins: (amount: unknown) => bigint) => {
  const FIELDS = ['stock_ledger', 'ledger_date', 'value_date', 'kind', 'quantity', 'amount'] as const;
  const days = dated(first, through);
  const moved = dated(first, last);
  const sums = new Map<string, Written>();
  const take = (rows: AppRecord<'erp_value_ledger'>[]) => {
    for (const { stock_ledger: row, value_date, kind, quantity, amount } of rows) {
      const day = dayText(value_date) < settled ? '' : dayText(value_date);
      const there = sums.get(`${row} ${day} ${kind}`);
      if (there) Object.assign(there, { quantity: there.quantity + counted(quantity), amount: there.amount + coins(amount) });
      else sums.set(`${row} ${day} ${kind}`, { row, day, kind: kind as Written['kind'], quantity: counted(quantity), amount: coins(amount) });
    }
  };
  // ⛔ Page by page: the job may have valued one ledger row again on very many days.
  if (item) await pagesBy(ctx, 'erp_value_ledger', 'item', [item], [...FIELDS], { ...(days && { value_date: days }), ...(moved && { ledger_date: moved }) }, take);
  await pagesBy(ctx, 'erp_value_ledger', 'stock_ledger', outside, [...FIELDS], { ...(through && { value_date: { $lte: through } }) }, take);
  return [...sums.values()];
};

/** What was in stock before a day and, when that was nothing, what left on the last day on which something moved: so all that there was went on it. */
interface StockBefore {
  quantity: bigint;
  went: LedgerRow[];
  /** Whether that does not say at which average it left. */
  hidden?: boolean;
  /** Whether something went back or came back on it. */
  undone?: boolean;
}
/** The last day before that one on which something moved. */
const lastMoved = async (ctx: Ctx, item: string, before: string) => {
  const [last] = await ctx.api.object('erp_stock_ledger').find({ where: { item, ledger_date: { $lt: before }, ...NOT_MOVED_WITHIN }, orderBy: [{ field: 'ledger_date', order: 'desc' }], fields: ['ledger_date'], limit: 1 });
  return last && dayText(last.ledger_date);
};
const stockBefore = async (ctx: Ctx, item: string, first: string): Promise<StockBefore> => {
  // An item is always in its base unit. The platform adds quantities up only by unit.
  const [moved] = await ctx.api.object('erp_stock_ledger').aggregate({ where: { item, ledger_date: { $lt: first }, ...NOT_MOVED_WITHIN }, groupBy: ['unit'], aggregations: [{ function: 'sum', field: 'quantity', alias: 'total' }] });
  const quantity = counted(moved?.total ?? 0);
  if (quantity > 0n) return { quantity, went: [] };
  const last = await lastMoved(ctx, item, first);
  if (!last) return { quantity, went: [] };
  const day = { $gte: last, $lt: first };
  const that_day = await rowsBy(ctx, 'erp_stock_ledger', 'item', [item], ['ledger_date', 'quantity', 'reason', 'reverses', 'source_object'], { ledger_date: day, ...NOT_MOVED_WITHIN });
  const went = that_day.filter((row) => Number(row.quantity) < 0);
  return { quantity, went, hidden: hidesItsAverage(that_day), undone: that_day.some((row) => row.reverses || row.reason === 'returned_to_supplier' || row.reason === 'returned_by_customer') };
};
/**
 * Of a day at the end of which nothing was left: whether only the day itself knows its average. So it is when some of what left went back and some did not: its average is that of the rest (rule 77). The same where work
 * orders may have taken it round, or gave back on it what they had used on it: the average is worked out without that (rule 133 of docs/stages/04/design.md). And in a ring of conversions (rule 365 of docs/stages/07/design.md).
 */
export const hidesItsAverage = (day: (OfADay & { id: string })[]) => {
  const went = day.filter((row) => Number(row.quantity) < 0);
  const used = new Set(went.filter((row) => isForOrder(row)).map(({ id }) => id));
  if (used.size && day.some((row) => cameBack(row) || used.has(row.reverses ?? '') || isMade(row) || isConverted(row, 1))) return true;
  const back = went.filter(({ reverses }) => reverses).length;
  // A return to a supplier goes back only when it names its receipt and is not reversed itself: otherwise it leaves at the average of the rest. Only that day knows which, so it is asked whenever something else left beside one.
  const returned = went.some(({ reason, reverses }) => !reverses && reason === 'returned_to_supplier');
  return (returned ? went.length > 1 : back > 0 && back < went.length) || mayBeInARing(day);
};
const leftWithReturns = ({ went, hidden }: StockBefore) => (hidden ? dayText(went[0].ledger_date) : null);

/**
 * Rule 78: the day that knows whether what there was before `first`, or what left last, tells a cost. Only what is worth nothing can tell none, and only where it was undone: goods that had come in before and go back on the
 * days worked out, whether or not any were left until then, or a day at the end of which nothing was there and on which something went back or came back. Null when it tells one, or when that is not asked.
 */
const toldNothing = async (ctx: Ctx, item: string, first: string, from: string, before: StockBefore, returns: Map<string, string>, ledger: Map<string, LedgerRow>, coins: (amount: unknown) => bigint, through?: string) => {
  const { went, undone } = before;
  const came = [...ledger.values()].filter((row) => Number(row.quantity) < 0 && dayText(row.ledger_date) >= first).flatMap((row) => ledger.get(returns.get(row.id) ?? row.reverses ?? '') ?? []).filter((row) => Number(row.quantity) > 0 && dayText(row.ledger_date) < first);
  if (!came.length && !(undone && went.length)) return null;
  const { opening, last_known } = await standing(ctx, item, first, from, before, coins, through);
  if ((last_known ?? opening).amount !== 0n) return null;
  return came.length ? came.map((row) => dayText(row.ledger_date)).sort()[0] : dayText(went[0].ledger_date);
};

/**
 * What was in stock before that day, and the average of the last day before it on which there was any. ⛔ Only with value rows dated before `from`. One for these goods that is dated later would have made `first` earlier, so
 * it was posted since that was asked, and the next run takes it. With `through` it can be dated after that day too, and does not count.
 */
const standing = async (ctx: Ctx, item: string, first: string, from: string, { quantity, went }: StockBefore, coins: (amount: unknown) => bigint, through?: string) => {
  const [worth] = await ctx.api.object('erp_value_ledger').aggregate({ where: { item, ledger_date: { $lt: first }, value_date: { $lt: from } }, aggregations: [{ function: 'sum', field: 'amount', alias: 'total' }] });
  const opening: Pool = { quantity, amount: coins(worth?.total ?? 0) };
  if (!went.length) return { opening, last_known: null };
  // What left has only rows that the job wrote, and one that is dated from `from` on would have made `first` earlier, unless it is dated after the day asked for.
  const cost = await rowsBy(ctx, 'erp_value_ledger', 'stock_ledger', went.map(({ id }) => id), ['amount'], through ? { value_date: { $lt: from } } : undefined);
  const sumOf = (values: bigint[]) => values.reduce((all, value) => all - value, 0n);
  return { opening, last_known: { quantity: sumOf(went.map((row) => counted(row.quantity))), amount: sumOf(cost.map(({ amount }) => coins(amount))) } };
};
