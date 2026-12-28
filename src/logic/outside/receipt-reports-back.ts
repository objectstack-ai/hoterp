import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx } from '../context.js';
import { dayText } from '../days.js';
import type { GoodsLine } from '../goods/documents.js';
import { meantFor, type MeantFor } from '../goods/goods-for.js';
import { take } from '../locks.js';
import { refuseBackTooEarly } from '../production/back-in-time.js';
import { numbersOf, writeNumbers } from '../production/order-numbers.js';
import { goodsOfBack, reversalOf, takeBack, type ReportBack } from '../production/report-back.js';
import { nameRows } from '../production/report-plan.js';
import { whole } from '../quantities.js';
import { allOf, byId, compare, inChunks } from '../records.js';
import { refuseInactive, type PostingRow } from '../stock/posting.js';
import { writeOnOrder } from './ordering.js';
import type { HeldWorks } from './receipt-reports.js';
import { sentChanges } from './sending.js';

/**
 * Rule 277 of docs/stages/05/design.md: reversing a receipt reverses the reports that it made, the last one posted first, and then its goods. `reverse`
 * (src/logic/goods/reverse-goods.ts) calls these in this order. What the reversal of one report asks and changes is in src/logic/production/report-back.ts.
 */

type Report = AppRecord<'erp_production_report'>;
type LedgerRow = AppRecord<'erp_stock_ledger'>;

/** The reports in force that these lines made, the last one first: they were written in the order in which they were posted, and got their numbers so. */
const reportsOf = async (ctx: Ctx, lines: { id: string }[]): Promise<Report[]> => {
  const found: Report[] = [];
  for (const some of inChunks(lines, 100)) found.push(...(await ctx.api.object('erp_production_report').find({ where: { receipt_line: { $in: some.map(({ id }) => id) }, status: 'posted' }, limit: 500 })));
  const number = ({ report_number }: Report) => report_number!;
  return found.sort((a, b) => number(b).length - number(a).length || compare(number(b), number(a)));
};
const ledgerOf = async (ctx: Ctx, reports: Report[], where: object = {}): Promise<LedgerRow[]> => {
  const rows: LedgerRow[] = [];
  for (const { id } of reports) {
    // Each pass of inspected pieces adds a row, so there can be any number.
    const own = await allOf(ctx, 'erp_stock_ledger', { source_object: 'erp_production_report', source_record: id, ...where });
    rows.push(...own.sort((a, b) => a.source_line_number! - b.source_line_number!));
  }
  return rows;
};

/**
 * Right after the receipt and before its orders: whoever finishes an inspection of the pieces or decides about them begins with the report and takes the orders then
 * (src/logic/quality/locks.ts). Answers how many good pieces of each line a decision has scrapped since, by its id, as whole numbers: rule 213 of docs/stages/06-quality/design.md.
 */
export const takeReports = async (ctx: Ctx, lines: { id: string }[]): Promise<Map<string, number>> => {
  const scrapped = new Map<string, number>();
  for (const { id, receipt_line } of await reportsOf(ctx, lines)) {
    await take(ctx, 'erp_production_report', id, 'status');
    const holds = await allOf(ctx, 'erp_hold', { source_record: id }, ['source_record']);
    for (const some of inChunks(holds, 100))
      for (const { quantity } of await allOf(ctx, 'erp_hold_decision', { hold: { $in: some.map((hold) => hold.id) }, decision: 'scrap', taken_back: false }, ['quantity']))
        scrapped.set(receipt_line!, (scrapped.get(receipt_line!) ?? 0) + whole(quantity));
  }
  return scrapped;
};

/** Before the transaction: what the reports brought in by batch, because only the lock row of a product with batches may be missing. */
export const cameInByReports = async (ctx: Ctx, purchase_receipt: string): Promise<LedgerRow[]> => {
  const lines = await ctx.api.object('erp_purchase_receipt_line').find({ where: { purchase_receipt, production_report: { $ne: null } }, fields: ['id'], limit: 500 });
  return lines.length ? ledgerOf(ctx, await reportsOf(ctx, lines), { batch: { $ne: null }, quantity: { $gt: 0 } }) : [];
};

export interface ReportsBack {
  rows: PostingRow[];
  /** What the reports had made for somebody, which gives up its reservation as far as the goods are needed. */
  meant: MeantFor[];
  list: ReportBack[];
  held: HeldWorks;
  date: string;
  /** The ids of the reversals. */
  reversals: string[];
}
export const NONE_BACK: ReportsBack = { rows: [], meant: [], list: [], held: { works: new Map(), operations: new Map(), goodsFor: new Map() }, date: '', reversals: [] };

/** Works out what goes back, when all orders are held, and marks the reports as reversed. Its `rows` go before the goods of the receipt. */
export const outsideReportsBack = async (
  ctx: Ctx, { lines, document, date, today }: { lines: GoodsLine[]; document: string; date: string; today: string }, held: HeldWorks,
): Promise<ReportsBack> => {
  if (!held.works.size) return NONE_BACK;
  const reports = await reportsOf(ctx, lines);
  const items = await byId(ctx, 'erp_item', [...held.works.values()].flatMap(({ order, materials }) => [order.product, ...materials.map(({ item }) => item)]), ['code', 'decimals']);
  const list: ReportBack[] = [];
  const goes = new Map<string, LedgerRow[]>();
  for (const original of reports) {
    await ctx.api.object('erp_production_report').update({ id: original.id, status: 'reversed' });
    const posted = await ledgerOf(ctx, [original]);
    // Rule 211: pieces that were inspected came in on the day they passed.
    const last = posted.map(({ ledger_date }) => dayText(ledger_date)).sort().pop();
    if (last && date < last) throw { code: 'REVERSED_TOO_EARLY', reason: 'pieces', params: { document, document_date: last } };
    list.push(await takeBack(ctx, { original, posted, work: held.works.get(original.work_order)!, items, document, date }));
    goes.set(original.work_order, [...(goes.get(original.work_order) ?? []), ...posted]);
  }
  for (const [work_order, posted] of goes) {
    const { order: { order_number }, materials } = held.works.get(work_order)!;
    if (materials.some(({ returned_quantity }) => Number(returned_quantity))) await refuseBackTooEarly(ctx, { work_order, order_number, document, goes: posted });
  }
  const rows = list.flatMap((one) => one.rows);
  refuseInactive(await byId(ctx, 'erp_warehouse', rows.map(({ warehouse }) => warehouse), ['code', 'active']), 'reversing');
  const batches = await byId(ctx, 'erp_batch', list.flatMap(({ made }) => made.map(({ batch }) => batch)), ['expires_on', 'blocked_since']);
  const meant = list.flatMap((back) => goodsOfBack(back, held.works.get(back.original.work_order)!, batches).flatMap(({ warehouse, ...goods }) => meantFor([goods], held.goodsFor, warehouse, today)));
  return { rows, meant, list, held, date, reversals: [] };
};

/** In `check` of the posting routine, after the order lines. */
export const writeReportsBack = async (ctx: Ctx, reports: ReportsBack): Promise<void> => {
  const { list, held: { works }, date } = reports;
  if (!list.length) return;
  const touched = [...works].filter(([id]) => list.some(({ original }) => original.work_order === id));
  await writeOnOrder(ctx, {
    named: new Set(list.map(({ original }) => original.operation)), orders: new Map(touched.map(([id, { order }]) => [id, order])),
    operations: new Map(touched.flatMap(([, { operations }]) => operations.map((operation) => [operation.id, operation] as const))),
  });
  // From their numbers on nobody else can enter a report until this transaction ends: the goods are held by then, as Reverse of a report has it.
  for (const some of inChunks(list, 100)) {
    const saved = await ctx.api.object('erp_production_report').insert(some.map(({ original }) => reversalOf(original, date, ctx.user!.id!)));
    for (const [i, { rows }] of some.entries()) nameRows(rows, saved[i]);
    reports.reversals.push(...saved.map(({ id }) => id));
  }
  for (const [id, { order, operations, materials }] of touched) {
    const items = await byId(ctx, 'erp_item', [order.product, ...materials.map(({ item }) => item)], ['decimals']);
    const decimals = new Map([...items].map(([item, { decimals }]) => [item, Number(decimals)]));
    const sent = await sentChanges(ctx, { order, operations });
    const changes = list.filter(({ original }) => original.work_order === id).map((one) => one.changes);
    await writeNumbers(ctx, id, ...changes, { order: { last_posted_on: dayText(order.today) }, operations: sent }, numbersOf({ order, operations, materials, decimals }));
  }
};

/** Gives them the time of the receipt's reversal. */
export const stampReportsBack = async (ctx: Ctx, { reversals }: ReportsBack, posted_at: string): Promise<void> => {
  for (const some of inChunks(reversals, 100)) await ctx.api.object('erp_production_report').update({ posted_at }, { multi: true, where: { id: { $in: some } } });
};
