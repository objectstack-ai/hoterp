import type { AppFieldName, AppRecord, AppRecordWrite } from '@objectstack/spec/data';
import { counted, fromCoins, fromCounted, inCoins } from '../amounts.js';
import type { Ctx } from '../context.js';
import { dayText } from '../days.js';
import { valueDays, type Moved, type Pool, type Written } from './average-days.js';
import { grouped, inParts, moment, rowsBy, sortedBy } from './reading.js';
import { inForce } from './value-rows.js';

/** An item that something new was posted about. */
export interface ToValue {
  item: string;
  /** The first day on which something is new: every day from there on is worked out again. Null for the first valuation, which begins with the first movement. */
  from: string | null;
  organization_id: string | null | undefined;
}
/** What the item costs in the end, for its row of `erp_item_cost`. The job writes `valued_through` itself. */
export type Figures = Pick<AppRecordWrite<'erp_item_cost'>, 'quantity' | 'unit' | 'value' | 'last_value' | 'last_quantity' | 'cost_missing' | 'missing_since'>;
/** Null when a conversion joins the item with others on one of its days, so that it cannot be valued by itself: joined.ts. */
export type ValueItem = (ctx: Ctx, item: ToValue) => Promise<Figures | null>;
export const CONVERSION = 'erp_conversion';

type LedgerRow = AppRecord<'erp_stock_ledger'>;
const LEDGER = ['ledger_date', 'quantity', 'unit', 'reason', 'reverses', 'source_object', 'source_record', 'source_line', 'source_line_number', 'source_document_number', 'posted_at'] as const;
/** Goods that only change their place have no value. */
const NOT_MOVED_WITHIN = { reason: { $ne: 'transfer' as const } };
/** What a line of these names: the line with which the goods had come or gone. */
const RETURNS = { erp_purchase_receipt: 'erp_purchase_receipt_line', erp_delivery: 'erp_delivery_line' } as const;
/** Rule 78: goods with these reasons, and those that a count found, are listed only when they came in at zero because there was nothing to take a cost from. What nobody knows a cost of is listed always. */
const TAKES_THE_AVERAGE = ['returned_by_customer', 'brought_back', 'found', 'count'];

/** Every row of the item that the condition selects. */
const every = async <O extends 'erp_stock_ledger' | 'erp_value_ledger'>(ctx: Ctx, object: O, item: string, fields: readonly AppFieldName<O>[], where: object) =>
  rowsBy(ctx, object, 'item' as AppFieldName<O>, [item], [...fields], where);

export const valueItem: ValueItem = async (ctx, { item, from, organization_id }) => {
  const force = (await inForce(ctx, organization_id))!; // the job looks before
  const read = await readItem(ctx, item, from, force);
  if ([...read.ledger.values()].some((row) => row.source_object === CONVERSION && (read.first === null || dayText(row.ledger_date) >= read.first))) return null;
  return writeValued(ctx, item, read, valueDays({ ...ownOf(read), first: read.first ?? '', from: from ?? '', open: force.open }), null, force);
};

/** Writes the value rows and what is missing, and answers what the item costs. `since`: from which day on goods without a cost had come to it over conversions too, or null. */
export const writeValued = async (ctx: Ctx, item: string, { cost, ledger, rows, first }: Read, valued: ReturnType<typeof valueDays>, since: string | null, force: { currency: string }): Promise<Figures> => {
  const posted_at = new Date().toISOString();
  for (const some of inParts(valued.added, 100))
    await ctx.api.object('erp_value_ledger').insert(some.map(({ row, day, quantity, amount, kind }) => {
      const { ledger_date, unit, source_object, source_record, source_line, source_line_number, source_document_number } = ledger.get(row)!;
      return {
        value_date: day, item, stock_ledger: row, ledger_date: dayText(ledger_date), quantity: fromCounted(quantity), unit, amount: fromCoins(amount, force.currency), kind: kind ?? 'average' as const, expected: false,
        source_object, source_record, source_line, source_line_number, source_document_number, posted_at,
      };
    }));

  // Nothing new changes what is missing on a day before those that were worked out.
  const still = cost.missing_since && first !== null && dayText(cost.missing_since) < first ? dayText(cost.missing_since) : null;
  const missing_since = since ?? still ?? valued.missing_since;
  await listMissing(ctx, cost, item, first, valued.missing.map(({ row, quantity }) => ({ row: ledger.get(row)!, quantity: fromCounted(quantity) })));
  const { closing, last_known } = valued;
  // Goods that only changed their place are news on a day on which nothing has a value: what was known stays.
  const known = !rows.some((row) => first === null || dayText(row.ledger_date) >= first)
    ? { last_value: cost.last_value, last_quantity: cost.last_quantity }
    : { last_value: last_known && fromCoins(last_known.amount, force.currency), last_quantity: last_known && fromCounted(last_known.quantity) };
  return {
    quantity: fromCounted(closing.quantity), unit: rows.at(-1)?.unit ?? cost.unit, value: fromCoins(closing.amount, force.currency),
    ...known, cost_missing: missing_since !== null, missing_since,
  };
};

/**
 * What an item costs, worked out from what is stored. `from` as in `ToValue`. With `through` from what is dated through that day: so a report says what a day looked like then, and what was posted later about it
 * is in it, but nothing that is dated later.
 */
export type Read = Awaited<ReturnType<typeof readItem>>;
export const ownOf = ({ moved, written, opening, last_known }: Read) => ({ rows: moved, written, opening, last_known });
/** `reach`: at least from this day on. */
export const readItem = async (ctx: Ctx, item: string, from: string | null, force: { currency: string; open: string }, through?: string, reach?: string) => {
  const cost = (await ctx.api.object('erp_item_cost').findOne({ where: { item }, fields: ['id', 'unit', 'last_value', 'last_quantity', 'missing_since', 'organization_id'] }))!;
  const coins = (amount: unknown) => inCoins(amount, force.currency);
  const ledger = new Map<string, LedgerRow>();
  const read = (rows: LedgerRow[]) => rows.filter(({ id }) => !ledger.has(id)).map((row) => (ledger.set(row.id, row), row));
  const between = (since: string | null, before: string | null) =>
    every(ctx, 'erp_stock_ledger', item, LEDGER, { ...NOT_MOVED_WITHIN, ...((since ?? before ?? through) && { ledger_date: { ...(since && { $gte: since }), ...(before ? { $lt: before } : through && { $lte: through }) } }) });
  /** By the id of a ledger row, the one with which its goods had come or gone, if a return says so. */
  const returns = new Map<string, string>();
  /** By the id of a ledger row, the work order and the batch, for orders from which something came back. */
  const made_for = new Map<string, string>();

  // What is new, and the days that it changes.
  const fresh = read(await between(from, null));
  let first = from;
  const reaches = (day: unknown) => { if (first !== null && dayText(day) < first) first = dayText(day); };
  await nameReturns(ctx, fresh, returns, ledger);
  let before: StockBefore | null = null;
  if (from !== null) {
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
    if (reach && reach < first!) first = reach;
    // Each step begins earlier than the one before.
    for (let since = from, earlier: string | null = first; earlier; earlier = (await goneWithoutCost(ctx, first!, returns, ledger, through)) ?? before!.begin) {
      reaches(earlier);
      if (first! < since) await nameReturns(ctx, read(await between(first, since)), returns, ledger);
      since = first!;
      before = await stockBefore(ctx, item, since, mayBeOfAnEmptyRing(onTheFirstDay([...ledger.values()].filter((row) => dayText(row.ledger_date) >= since))));
    }
  }

  // Goods that came back to where the days worked out begin after they had left: with them all that came back of the same.
  const inside = (row: LedgerRow) => first === null || dayText(row.ledger_date) >= first;
  const left = [...ledger.values()].filter((row) => Number(row.quantity) > 0 && inside(row)).flatMap((row) => [...(row.reverses ? [row.reverses] : []), ...(returns.has(row.id) ? [returns.get(row.id)!] : [])]);
  const outside = (await rowsOfLedger(ctx, left, ledger)).concat([...ledger.values()].filter((row) => left.includes(row.id) && !inside(row)));
  await nameReturns(ctx, outside, returns, ledger);
  // What came back from a work order takes its value from everything that had left for that order.
  const orders = await ordersOf(ctx, item, [...ledger.values()].filter(inside), 'returned');
  read(orders.rows);
  for (const [row, order] of orders.of) made_for.set(row, order);
  await othersBack(ctx, [...new Set(outside)].filter((row) => Number(row.quantity) < 0), returns, ledger, read);

  // What came back later than the day asked for was read with what came back before.
  if (through) for (const { id, ledger_date } of [...ledger.values()]) if (dayText(ledger_date) > through) ledger.delete(id);
  // ⛔ Only of what was read above: a posting that is done by now, and was not then, has value rows for goods that are not here.
  const written = (await writtenOf(ctx, item, first, [...ledger.values()].filter((row) => !inside(row)).map(({ id }) => id), coins)).filter(({ row, day }) => ledger.has(row) && !(through && day > through));
  const rows = sortedBy([...ledger.values()], (row) => dayText(row.ledger_date), (row) => moment(row.posted_at), (row) => row.source_document_number, (row) => Number(row.source_line_number), (row) => row.id);
  const { opening, last_known } = first === null ? { opening: { quantity: 0n, amount: 0n }, last_known: null } : await standing(ctx, item, first, from!, before!, coins, through);
  const moved = rows.map((row): Moved => ({
    id: row.id, day: dayText(row.ledger_date), quantity: counted(row.quantity), reverses: row.reverses ?? null, returns: returns.get(row.id) ?? null, made_for: made_for.get(row.id),
    listed: TAKES_THE_AVERAGE.includes(row.reason) ? 'when_nothing_there' : 'always',
  }));
  return { cost, ledger, rows, first, moved, written, opening, last_known };
};

type Listed = AppRecordWrite<'erp_goods_without_cost'>;
/** Brings the rows of `erp_goods_without_cost` of the days that were worked out to what is missing on them now. */
const listMissing = async (ctx: Ctx, { id: item_cost, organization_id }: AppRecord<'erp_item_cost'>, item: string, first: string | null, missing: { row: LedgerRow; quantity: number }[]) => {
  const Goods = ctx.api.object('erp_goods_without_cost');
  const listed = new Map((await rowsBy(ctx, 'erp_goods_without_cost', 'item_cost', [item_cost], ['stock_ledger', 'quantity'], first === null ? {} : { ledger_date: { $gte: first } })).map((row) => [row.stock_ledger, row]));
  const added: Listed[] = [];
  for (const { row, quantity } of missing) {
    const there = listed.get(row.id);
    listed.delete(row.id);
    const { ledger_date, unit, source_object, source_record, source_line_number, source_document_number } = row;
    if (!there) added.push({ item_cost, item, stock_ledger: row.id, ledger_date: dayText(ledger_date), quantity, unit, source_object, source_record, source_line_number, source_document_number, reason: row.reason as Listed['reason'], ...(organization_id && { organization_id }) });
    else if (Number(there.quantity) !== quantity) await Goods.update({ quantity }, { multi: true, where: { id: there.id, item } });
  }
  for (const some of inParts([...listed.values()], 200)) await Goods.delete({ multi: true, where: { id: { $in: some.map(({ id }) => id) }, item } });
  for (const some of inParts(added, 100)) await Goods.insert(some);
};

/** Those of these rows that are not read yet. */
const rowsOfLedger = async (ctx: Ctx, ids: (string | null | undefined)[], ledger: Map<string, LedgerRow>) => {
  const rows = await rowsBy(ctx, 'erp_stock_ledger', 'id', ids.filter((id): id is string => id != null && !ledger.has(id)), [...LEDGER]);
  for (const row of rows) ledger.set(row.id, row);
  return rows;
};

/** Finds the row that a return names: what a supplier gets back by a return, and what a customer brings back. */
export const nameReturns = async (ctx: Ctx, rows: LedgerRow[], returns: Map<string, string>, ledger: Map<string, LedgerRow>) => {
  for (const [object, lines] of Object.entries(RETURNS)) {
    const back = rows.filter((row) => row.source_object === object && !row.reverses && !returns.has(row.id) && Number(row.quantity) < 0 === (object === 'erp_purchase_receipt'));
    if (!back.length) continue;
    const named = new Map((await rowsBy(ctx, lines, 'id', back.map(({ source_line }) => source_line), ['returned_line'])).flatMap(({ id, returned_line }) => (returned_line ? [[id, returned_line] as const] : [])));
    const from = new Map((await rowsBy(ctx, 'erp_stock_ledger', 'source_line', named.values(), [...LEDGER], { source_object: object, reverses: null })).map((row) => [row.source_line, row]));
    for (const row of back) {
      const origin = from.get(named.get(row.source_line) ?? '');
      if (!origin) continue;
      returns.set(row.id, origin.id);
      if (!ledger.has(origin.id)) ledger.set(origin.id, origin);
    }
  }
};

/** What leaves for a work order: what is issued, and what a report takes. */
const LEAVES_FOR_ORDERS = ['erp_material_issue', 'erp_production_report'] as const;
const isForOrder = (row: LedgerRow) => LEAVES_FOR_ORDERS.some((object) => object === row.source_object);
/**
 * Rule 129 of docs/stages/04/design.md: everything of the item that left for the work orders of these rows and came back from them, and by its id the order and the batch. A reversal is
 * among the rows and has no order: it counts through what it reverses. `returned`: only of the orders to which a return among these rows belongs.
 */
const ordersOf = async (ctx: Ctx, item: string, rows: LedgerRow[], which: 'all' | 'returned') => {
  const found = { rows: [] as LedgerRow[], of: new Map<string, string>() };
  const some = rows.filter((row) => isForOrder(row) && (which === 'all' || cameBack(row)));
  if (!some.length) return found;
  const orders = new Set<string>();
  for (const object of LEAVES_FOR_ORDERS)
    for (const { work_order } of await rowsBy(ctx, object, 'id', some.filter((row) => row.source_object === object).map((row) => row.source_record), ['work_order'])) orders.add(work_order);
  for (const object of LEAVES_FOR_ORDERS) {
    const order = new Map((await rowsBy(ctx, object, 'work_order', orders, ['work_order'])).map((document) => [document.id, document.work_order]));
    // ⛔ Not what a report made: that may be the same item, when pieces are worked on again.
    for (const row of await rowsBy(ctx, 'erp_stock_ledger', 'source_record', order.keys(), [...LEDGER, 'batch'], { item, source_object: object })) {
      if (!row.reverses && Number(row.quantity) > 0 && !cameBack(row)) continue;
      found.rows.push(row);
      if (!row.reverses) found.of.set(row.id, `${order.get(row.source_record)} ${row.batch ?? ''}`);
    }
  }
  return found;
};
const cameBack = (row: LedgerRow) => row.source_object === 'erp_material_issue' && Number(row.quantity) > 0 && !row.reverses;

/** Everything that brought these goods back, and whether that was taken back in turn. */
const othersBack = async (ctx: Ctx, left: LedgerRow[], returns: Map<string, string>, ledger: Map<string, LedgerRow>, read: (rows: LedgerRow[]) => LedgerRow[]) => {
  if (!left.length) return;
  const back = read(await rowsBy(ctx, 'erp_stock_ledger', 'reverses', left.map(({ id }) => id), [...LEDGER]));
  const delivered = left.filter((row) => row.source_object === 'erp_delivery');
  if (delivered.length) {
    const lines = await rowsBy(ctx, 'erp_delivery_line', 'returned_line', delivered.map(({ source_line }) => source_line), ['returned_line']);
    const rows = await rowsBy(ctx, 'erp_stock_ledger', 'source_line', lines.map(({ id }) => id), [...LEDGER], { source_object: 'erp_delivery', reverses: null });
    back.push(...read(rows));
    await nameReturns(ctx, rows, returns, ledger);
  }
  read(await rowsBy(ctx, 'erp_stock_ledger', 'reverses', back.map(({ id }) => id), [...LEDGER]));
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
  const rows = await rowsBy(ctx, 'erp_stock_ledger', 'source_line', lines.map(({ id }) => id), [...LEDGER], { source_object: 'erp_purchase_receipt', reverses: null });
  for (const row of rows) if (!ledger.has(row.id)) ledger.set(row.id, row);
  await nameReturns(ctx, rows, returns, ledger);
  const counts = (row: { ledger_date: unknown }) => !through || dayText(row.ledger_date) <= through;
  const undone = new Set((await rowsBy(ctx, 'erp_stock_ledger', 'reverses', [...came, ...rows].map(({ id }) => id), [...LEDGER])).map((row) => (ledger.has(row.id) || ledger.set(row.id, row), row)).filter(counts).map(({ reverses }) => reverses));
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

/** The value rows of what moved from `first` on, and of these rows from before it. Those of one row, day and kind are added up. */
const writtenOf = async (ctx: Ctx, item: string, first: string | null, outside: string[], coins: (amount: unknown) => bigint) => {
  const FIELDS = ['stock_ledger', 'ledger_date', 'value_date', 'kind', 'quantity', 'amount'] as const;
  const rows = [
    ...(await every(ctx, 'erp_value_ledger', item, FIELDS, first === null ? {} : { value_date: { $gte: first } })).filter((row) => first === null || dayText(row.ledger_date) >= first),
    ...(await rowsBy(ctx, 'erp_value_ledger', 'stock_ledger', outside, [...FIELDS])),
  ];
  const sums = new Map<string, Written>();
  for (const { stock_ledger: row, value_date, kind, quantity, amount } of rows) {
    const day = dayText(value_date);
    const there = sums.get(`${row} ${day} ${kind}`);
    if (there) Object.assign(there, { quantity: there.quantity + counted(quantity), amount: there.amount + coins(amount) });
    else sums.set(`${row} ${day} ${kind}`, { row, day, kind: kind as Written['kind'], quantity: counted(quantity), amount: coins(amount) });
  }
  return [...sums.values()];
};

/** What was in stock before a day and, when that was nothing, what left on the last day on which something moved: so all that there was went on it. */
interface StockBefore {
  quantity: bigint;
  went: LedgerRow[];
  /** That last day, when only the day itself knows its average, so that the calculation has to begin with it. */
  begin: string | null;
}
/** `ring`: the first day that is worked out may be of an empty ring. Then what was known before counts for the days after it, also when there was stock. */
const stockBefore = async (ctx: Ctx, item: string, first: string, ring: boolean): Promise<StockBefore> => {
  // An item is always in its base unit. The platform adds quantities up only by unit.
  const [moved] = await ctx.api.object('erp_stock_ledger').aggregate({ where: { item, ledger_date: { $lt: first }, ...NOT_MOVED_WITHIN }, groupBy: ['unit'], aggregations: [{ function: 'sum', field: 'quantity', alias: 'total' }] });
  const quantity = counted(moved?.total ?? 0);
  if (quantity > 0n && !ring) return { quantity, went: [], begin: null };
  const [last] = await ctx.api.object('erp_stock_ledger').find({ where: { item, ledger_date: { $lt: first }, ...NOT_MOVED_WITHIN }, orderBy: [{ field: 'ledger_date', order: 'desc' }], fields: ['ledger_date'], limit: 1 });
  if (!last) return { quantity, went: [], begin: null };
  const day = dayText(last.ledger_date);
  if (quantity > 0n) return { quantity, went: [], begin: day };
  const rows = await rowsBy(ctx, 'erp_stock_ledger', 'item', [item], ['ledger_date', 'quantity', 'reason', 'reverses', 'source_object'], { ledger_date: { $gte: day, $lt: first }, ...NOT_MOVED_WITHIN });
  return { quantity, went: rows.filter((row) => Number(row.quantity) < 0), begin: hidesItsAverage(rows) ? day : null };
};
type OfADay = Pick<LedgerRow, 'quantity' | 'reason' | 'reverses' | 'source_object'>;
/** Of a day after which nothing was left: whether what left it does not say at which average. Where some of it went back and some did not, the average is that of the rest (rule 77). */
export const hidesItsAverage = (rows: OfADay[]) => {
  const went = rows.filter((row) => Number(row.quantity) < 0);
  const back = went.filter(({ reason, reverses }) => reverses || reason === 'returned_to_supplier').length;
  return (back > 0 && back < went.length) || mayBeOfAnEmptyRing(rows);
};
const onTheFirstDay = (rows: LedgerRow[]) => {
  const first = rows.map((row) => dayText(row.ledger_date)).sort()[0];
  return rows.filter((row) => dayText(row.ledger_date) === first);
};
/** Rule 365 of docs/stages/07/design.md: an item of a ring is converted and comes from a conversion on the same day. An empty ring leaves no average, and whether it was empty only the items of the ring know together. */
const mayBeOfAnEmptyRing = (day: OfADay[]) => [-1, 1].every((side) => day.some((row) => row.source_object === CONVERSION && !row.reverses && Math.sign(Number(row.quantity)) === side));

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
