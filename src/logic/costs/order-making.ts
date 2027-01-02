import type { AppFieldName, AppRecord } from '@objectstack/spec/data';
import { counted } from '../amounts.js';
import type { Ctx } from '../context.js';
import { dayText } from '../days.js';
import type { Making } from './circles.js';
import { asMakings, CONVERSION } from './lines-of-conversions.js';
import { grouped, moment, rowsBy, sortedBy } from './reading.js';

/** What work orders used and made, read from the documents of each: for order-figures.ts, and for the circles of average.ts. */

export type LedgerRow = AppRecord<'erp_stock_ledger'>;
const LEDGER = ['item', 'unit', 'batch', 'ledger_date', 'quantity', 'reason', 'reverses', 'source_object', 'source_record', 'source_line', 'source_line_number', 'source_document_number', 'posted_at'] as const;
/** What names a work order and moves goods for it. */
export const FOR_ORDERS = ['erp_material_issue', 'erp_production_report'] as const;
/** The rows of the stock ledger of which a field is one of these. */
export const ledgerBy = (ctx: Ctx, field: 'id' | 'item' | 'reverses' | 'source_line' | 'source_record', values: Iterable<string>, where?: object): Promise<LedgerRow[]> => rowsBy(ctx, 'erp_stock_ledger', field, values, [...LEDGER], where);
/** What a value row says of the row of the stock ledger that it is about. */
export const valueOf = ({ id: stock_ledger, item, ledger_date, unit, source_object, source_record, source_line, source_line_number, source_document_number }: LedgerRow) =>
  ({ item, stock_ledger, ledger_date: dayText(ledger_date), unit, source_object, source_record, source_line, source_line_number, source_document_number });
type Named = Pick<LedgerRow, 'source_object' | 'source_record'>;
const POSTED = { status: { $ne: 'draft' } };

/** The work orders of these rows of the stock ledger, by the id of the document. Rows of other documents have none. */
export const ordersBehind = async (ctx: Ctx, rows: Named[]) => {
  const orders = new Map<string, string>();
  for (const object of FOR_ORDERS)
    for (const { id, work_order } of await rowsBy(ctx, object, 'id', rows.filter((row) => row.source_object === object).map((row) => row.source_record), ['work_order'])) orders.set(id, work_order);
  return orders;
};

export interface Made {
  making: Making;
  order: AppRecord<'erp_work_order'>;
  /** By id: all that moved for the order, with the reversals. */
  ledger: Map<string, LedgerRow>;
}
/** Everything that was posted for these orders. */
export const makingsOf = async (ctx: Ctx, ids: Iterable<string>, more: AppFieldName<'erp_work_order'>[] = []): Promise<Map<string, Made>> => {
  const orders = await rowsBy(ctx, 'erp_work_order', 'id', ids, ['product', 'finished_on', ...more]);
  const of = new Map<string, string>();
  const rows: LedgerRow[] = [];
  for (const object of FOR_ORDERS) {
    const documents = await rowsBy(ctx, object, 'work_order', orders.map(({ id }) => id), ['work_order'], POSTED);
    for (const { id, work_order } of documents) of.set(id, work_order);
    rows.push(...(await ledgerBy(ctx, 'source_record', documents.map(({ id }) => id), { source_object: object })));
  }
  const byOrder = grouped(sortedBy(rows, (row) => moment(row.posted_at), (row) => row.source_document_number, (row) => Number(row.source_line_number), (row) => row.id), (row) => of.get(row.source_record)!);
  return new Map(orders.map((order) => {
    const own = byOrder.get(order.id) ?? [];
    const reversed = new Map(own.flatMap((row) => (row.reverses ? [[row.reverses, dayText(row.ledger_date)] as const] : [])));
    const making: Making = { id: order.id, product: order.product, finished_on: order.finished_on ? dayText(order.finished_on) : null, made: [], used: [] };
    for (const row of own) {
      if (row.reverses) continue;
      const some = { row: row.id, day: dayText(row.ledger_date), quantity: counted(row.quantity), reversed: reversed.get(row.id) ?? null };
      if (row.reason === 'made') making.made.push(some);
      else making.used.push({ ...some, item: row.item, batch: row.batch ?? '' });
    }
    return [order.id, { making, order, ledger: new Map(own.map((row) => [row.id, row])) }];
  }));
};

/** What a report made whose cost is not what it will be in this run. `reversed`: it has the cost still that its order takes back. Otherwise the job has not met it yet. */
export interface Unsettled {
  order: string;
  row: string;
  day: string;
  reversed: boolean;
}
/** Rule 130: what reports of these orders made that the job has not met yet, and what is reversed by now and has its cost still. What was reversed before the job met it never gets one. */
export const notMet = async (ctx: Ctx, orders: Iterable<string>): Promise<Unsettled[]> => {
  // ⛔ Not by `makingsOf`: nothing of what the orders used is asked for here.
  const reports = new Map((await rowsBy(ctx, 'erp_production_report', 'work_order', orders, ['work_order'], POSTED)).map(({ id, work_order }) => [id, work_order]));
  const rows = await rowsBy(ctx, 'erp_stock_ledger', 'source_record', reports.keys(), ['source_record', 'ledger_date'], { source_object: 'erp_production_report', reason: 'made', reverses: null });
  const back = new Set((await rowsBy(ctx, 'erp_stock_ledger', 'reverses', rows.map(({ id }) => id), ['reverses'])).map(({ reverses }) => reverses));
  const made = rows.map(({ id: row, source_record, ledger_date }) => ({ order: reports.get(source_record)!, row, day: dayText(ledger_date), reversed: back.has(row) }));
  const met = new Map<string, number>();
  for (const { stock_ledger, quantity } of await rowsBy(ctx, 'erp_value_ledger', 'stock_ledger', made.map(({ row }) => row), ['stock_ledger', 'quantity'], { kind: 'material' }))
    met.set(stock_ledger, (met.get(stock_ledger) ?? 0) + Number(quantity));
  return made.filter(({ row, reversed }) => (reversed ? Boolean(met.get(row)) : !met.has(row)));
};

const lowest = (days: Iterable<string>) => [...days].sort()[0];
const highest = (days: Iterable<string>) => [...days].sort().at(-1)!;

/** Rule 133: every order that made something on one of these days from which the item can have come, directly or over others, with all that it used and made. And so every line of a conversion. */
export const madeAround = async (ctx: Ctx, item: string, days: Set<string>): Promise<Making[]> => {
  const found = new Map<string, Making>();
  const between = { $gte: lowest(days), $lte: highest(days) };
  const seen = new Set([item]);
  for (let items = [item]; items.length;) {
    const came = (await rowsBy(ctx, 'erp_stock_ledger', 'item', items, ['ledger_date', 'source_object', 'source_record'], { reason: { $in: ['made', 'converted'] }, source_object: { $in: ['erp_production_report', CONVERSION] }, quantity: { $gt: 0 }, reverses: null, ledger_date: between }))
      .filter((row) => days.has(dayText(row.ledger_date)));
    const others = [...new Set((await ordersBehind(ctx, came)).values())].filter((id) => !found.has(id));
    const converted = new Set(came.filter((row) => row.source_object === CONVERSION).map((row) => row.source_record));
    const makings = [...[...(await makingsOf(ctx, others)).values()].map(({ making }) => making), ...(converted.size ? await asMakings(ctx, converted) : [])].filter(({ id, conversion, product }) => !found.has(id) && (!conversion || items.includes(product)));
    items = [];
    for (const making of makings) {
      found.set(making.id, making);
      const on = new Set(making.made.map(({ day }) => day).filter((day) => days.has(day)));
      for (const used of making.used) if (on.has(used.day) && !seen.has(used.item)) items.push(...(seen.add(used.item), [used.item]));
    }
  }
  return [...found.values()];
};
/** The days on which an order both used and made something. */
export const bothOn = ({ made, used }: Making) => new Set(made.map(({ day }) => day).filter((day) => used.some((some) => some.day === day && some.quantity < 0n)));
