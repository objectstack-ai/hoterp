import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx } from '../context.js';
import { dayText } from '../days.js';
import type { Goods } from '../goods/goods-for.js';
import { planForPieces } from '../quality/workshop/report.js';
import { fromWhole, inDecimals, whole } from '../quantities.js';
import { byId } from '../records.js';
import type { Finding } from '../refusals.js';
import { usualShelves } from '../shelves/shelves.js';
import { namesOf } from '../stock/names.js';
import { refuseFuture, refuseInactive, type PostingRow, type Taken } from '../stock/posting.js';
import { placeOf } from '../stock/reserved.js';
import { moreGoodAllowed, passedOn, processedAt, reportedOf, type OrderChanges } from './order-numbers.js';
import { piecesFor, rowsOfTaken, whatReportTakes } from './report-takes.js';
import { titleOf, type Material, type Operation, type WorkOrder } from './work-orders.js';

/**
 * Rules 114 to 118 of docs/stages/04/design.md: what one report is checked for, what it moves and what it changes. For Report and Post of a report (post-report.ts), and for a
 * receipt of outside work, which is the report of it (rule 276 of docs/stages/05/design.md, src/logic/outside/receipt-reports.ts).
 *
 * ```ts
 * const plan = await planOf(ctx, entered, { order, materials, operations }, …);  // all that needs no stock, before the transaction and in it
 * const batch = await batchOf(ctx, plan);                                         // before the transaction: makes it when there is none
 * await holdBatches(ctx, [batch]);                                                // in it, before the balances
 * await postRows(ctx, { …, rows: rowsOfReport(plan, batch), check: async (balances, taken) => {
 *   await refuseTaken(ctx, plan, taken);
 *   if (batch) await dateBatch(ctx, batch, plan);
 *   const changes = changesOf(plan, taken);                                       // on the operation and its materials
 * } });
 * ```
 */

/** What somebody enters of a report. One of Start has its draft's `id`, number and the moment it was started. */
export interface Entered {
  id?: string;
  report_number?: string | null;
  work_order: string;
  operation: string;
  report_date?: string | null;
  good_quantity?: number | null;
  scrapped_quantity?: number | null;
  scrap_reason?: AppRecord<'erp_production_report'>['scrap_reason'];
  minutes?: number | string | null;
  started_at?: string | null;
  batch_number?: string | null;
  done_by?: string | null;
  report_anyway?: boolean | null;
  person?: string;
  receipt_line?: string;
}
/** A work order with its materials and operations, as they are before the report. */
export interface Work {
  order: WorkOrder;
  materials: Material[];
  operations: Operation[];
}
export type Plan = Awaited<ReturnType<typeof planOf>>;
export type Batch = AppRecord<'erp_batch'> | null;
/** What Report and a receipt say differently: that nothing was entered, and that the reason for the scrap is missing. */
export interface Missing {
  nothing: { code: string; params?: Record<string, string> };
  reason: { code: string; params?: Record<string, string> };
}

/** A count of an item in its decimals, to show to a person. */
export const inUnitOf = (item: { decimals: unknown }) => (count: number) => inDecimals(count, Number(item.decimals));

/** The pieces of a report (rule 114): none below zero, and no more decimals than the product has. For the hook and for whatever posts a report. */
export const checkPieces = (product: Pick<AppRecord<'erp_item'>, 'code' | 'decimals'>, ...quantities: number[]) => {
  const decimals = Number(product.decimals);
  for (const quantity of quantities) {
    const refuse = (reason: string) => {
      throw { code: 'MADE_QUANTITY_NOT_POSSIBLE', reason, params: { item: product.code, quantity: String(quantity), decimals: String(decimals) } };
    };
    if (!(quantity >= 0)) refuse('negative');
    if (fromWhole(whole(quantity)) !== quantity || whole(quantity) % 10 ** (5 - decimals) !== 0) refuse(decimals === 0 ? 'whole' : 'decimals');
  }
};

/** The operation of an order that is reported (rule 114). */
export const reportedOne = async (ctx: Ctx, id: string, order: WorkOrder, operations: Operation[]): Promise<Operation> => {
  const operation = operations.find((step) => step.id === id);
  if (operation && operation.reported) return operation;
  const other = operation || (await ctx.api.object('erp_work_order_operation').findOne({ where: { id } }));
  if (!other) throw { code: 'DOCUMENT_NOT_FOUND' };
  throw { code: 'OPERATION_NOT_REPORTED', ...(operation ? {} : { reason: 'other_order' }), params: { operation: titleOf(other as Operation), order: order.order_number } };
};

/**
 * Checks all that needs no stock, and answers what is to be posted. `minutes` are the ones that were worked, and `warehouse` is where good pieces of the last operation come in. It
 * changes nothing on the records it gets, and they are to stay as they are until the report is written.
 */
export const planOf = async (ctx: Ctx, entered: Entered, { order, materials, operations }: Work, { minutes, warehouse, missing }: { minutes: number; warehouse: string | null; missing: Missing }) => {
  const operation = await reportedOne(ctx, entered.operation, order, operations);
  const reported = reportedOf(operations);
  const at = reported.indexOf(operation);
  const isLast = at === reported.length - 1;
  const items = await byId(ctx, 'erp_item', [order.product, ...materials.map(({ item }) => item)], ['code', 'decimals', 'batch_tracked', 'shelf_life_days']);
  const decimals = new Map([...items].map(([id, item]) => [id, Number(item.decimals)]));
  const product = items.get(order.product)!;
  const inWords = inUnitOf(product);

  const report = {
    ...entered, product: order.product, base_unit: order.base_unit, minutes, report_date: dayText(entered.report_date || order.today),
    good_quantity: Number(entered.good_quantity || 0), scrapped_quantity: Number(entered.scrapped_quantity || 0), scrap_reason: entered.scrap_reason, batch_number: String(entered.batch_number ?? '').trim() || null,
    product_warehouse: null as string | null,
  };
  checkPieces(product, report.good_quantity, report.scrapped_quantity);
  const good = whole(report.good_quantity);
  const pieces = good + whole(report.scrapped_quantity);
  if (pieces === good) report.scrap_reason = null;
  else if (!report.scrap_reason) throw missing.reason;
  if (report.batch_number && !isLast) throw { code: 'BATCH_NUMBER_NOT_USED', reason: 'not_last', params: { item: product.code, operation: titleOf(operation) } };
  if (report.batch_number && !product.batch_tracked) throw { code: 'BATCH_NUMBER_NOT_USED', params: { item: product.code } };

  // 115: not more than the operation was given, and not more good pieces than are wanted.
  if (at > 0 && pieces) {
    const before = reported[at - 1];
    const given = passedOn(before) - processedAt(operation);
    if (pieces > given) {
      const [waiting, held] = [whole(before.to_inspect_quantity || 0), whole(before.held_quantity || 0)];
      const params = { operation: titleOf(operation), before: titleOf(before), processed: inWords(pieces), given: inWords(given) };
      throw waiting + held ? { code: 'MORE_THAN_GIVEN', reason: 'not_passed_on', params: { ...params, waiting: inWords(waiting), held: inWords(held) } } : { code: 'MORE_THAN_GIVEN', params };
    }
  }
  if (good) {
    const wanted = moreGoodAllowed(operation, order, reported, product.decimals);
    if (good > wanted) throw { code: 'MORE_THAN_WANTED', params: { operation: titleOf(operation), order: order.order_number, good: inWords(good), most: inWords(Math.max(0, wanted)) } };
  }

  const now = { order, operation, operations, materials, report, decimals };
  const takes = whatReportTakes(now);
  // 114: nothing was made and nobody worked, but what is owed can still be taken.
  const isEmpty = !pieces && !minutes;
  if (isEmpty && !takes.length) throw missing.nothing;
  // 202 and 211 of docs/stages/06-quality/design.md: pieces that are inspected come into stock when they pass.
  const inspected_by = good > 0 ? await planForPieces(ctx, { order, operation, isLast }) : null;
  const comesIn = isLast && good > 0 && !inspected_by;
  report.product_warehouse = comesIn ? warehouse : null;
  refuseInactive(await byId(ctx, 'erp_warehouse', [...takes.map(({ material }) => material.warehouse), report.product_warehouse], ['code', 'active']));
  refuseFuture(report.report_date, dayText(order.today));
  // Rule 386 of docs/stages/07/design.md: what it makes is put on the usual shelf.
  const shelf = report.product_warehouse ? (await usualShelves(ctx, [{ item: order.product, warehouse: report.product_warehouse }])).get(order.product + '|' + report.product_warehouse)?.shelf ?? null : null;
  return { ...now, shelf, product, pieces, takes, isEmpty, isLast, comesIn, inspected_by, missing, batch_number: isLast && good > 0 && product.batch_tracked ? report.batch_number || order.order_number : null };
};

/** 118: the batch that a report goes into. */
export const findBatch = async (ctx: Ctx, { order, batch_number }: Pick<Plan, 'order' | 'batch_number'>): Promise<Batch> =>
  (batch_number ? ctx.api.object('erp_batch').findOne({ where: { item: order.product, batch_number } }) : null);

/** The same, made when there is none. Before the transaction, because in it PostgreSQL would not go on once somebody else's batch was faster. */
export const batchOf = async (ctx: Ctx, plan: Plan): Promise<Batch> => {
  const { order, product, report, batch_number } = plan;
  const batch = await findBatch(ctx, plan);
  if (batch || !batch_number) return batch;
  try {
    return await ctx.api.object('erp_batch').insert({ item: order.product, batch_number, made_on: report.report_date, expires_on: expiryOf(product, report.report_date) });
  } catch (error) {
    // Somebody else's first report was faster, which is as good.
    const made = await findBatch(ctx, plan).catch(() => null);
    if (made) return made;
    throw error;
  }
};

const expiryOf = ({ shelf_life_days }: { shelf_life_days?: number | null }, made_on: string) => (shelf_life_days ? new Date(Date.parse(made_on) + shelf_life_days * 86400000).toISOString().slice(0, 10) : null);

/** In the transaction: the batch, which has to be there by now. */
export const batchThere = async (ctx: Ctx, plan: Plan): Promise<Batch> => {
  const batch = await findBatch(ctx, plan);
  // The document or its order was changed in the same instant, so that it needs a batch only now.
  if (plan.batch_number && !batch) throw { code: 'DOCUMENT_BUSY', params: { document: plan.batch_number } };
  return batch;
};
/**
 * Holds these batches before their balance rows, in the order that Block Batch has (docs/stages/06-quality/design.md, *Order of writes*). Held first, they can be dated last.
 */
export const holdBatches = async (ctx: Ctx, batches: Batch[]): Promise<void> => {
  const held = new Map(batches.flatMap((batch) => (batch ? [[batch.id, batch] as const] : [])));
  for (const id of [...held.keys()].sort()) await ctx.api.object('erp_batch').update({ batch_number: held.get(id)!.batch_number }, { multi: true, where: { id } });
};

/**
 * 118: a batch of which nothing is in the ledger, or nothing that was not reversed, and that no other report in force names, is dated as if it were new. Answers the expiry that
 * this replaced. The batch is held, because another order may report into it, from another warehouse.
 */
export const dateBatch = async (ctx: Ctx, batch: AppRecord<'erp_batch'>, { order, product, report }: Plan): Promise<Replaced | undefined> => {
  const Batch = ctx.api.object('erp_batch');
  const Ledger = ctx.api.object('erp_stock_ledger');
  const where = { item: order.product, batch: batch.id };
  const rows = await Ledger.count({ where });
  if (rows && rows !== 2 * (await Ledger.count({ where: { ...where, reverses: { $ne: null } } }))) return;
  // The pieces of that one wait to be inspected, or were rejected (rule 211 of docs/stages/06-quality/design.md).
  if (await ctx.api.object('erp_production_report').count({ where: { batch: batch.id, status: 'posted', id: { $ne: report.id || '' } } })) return;
  const { made_on, expires_on } = (await Batch.findOne({ where: { id: batch.id } }))!;
  const [was, is] = [expires_on && dayText(expires_on), expiryOf(product, report.report_date) || (expires_on && dayText(expires_on)) || null];
  if (!made_on || dayText(made_on) !== report.report_date || is !== (was || null)) await Batch.update({ id: batch.id, made_on: report.report_date, expires_on: is });
  return was && was !== is ? { batch: batch.batch_number, was, made_on: report.report_date, expires_on: is } : undefined;
};
export interface Replaced {
  batch: string;
  was: string;
  made_on: string;
  expires_on: string | null;
}

/** What it moves, for the posting routine: the materials it takes, and the good pieces that come in. A report without an id gets it from `nameRows`. */
export const rowsOfReport = ({ order, report, shelf, takes, comesIn }: Plan, batch: Batch): PostingRow[] => [
  ...rowsOfTaken(takes, { ...report, date: report.report_date }),
  ...(comesIn ? [{
    item: order.product, warehouse: report.product_warehouse!, batch: batch && batch.id, shelf, quantity: report.good_quantity, unit: order.base_unit, date: report.report_date, reason: 'made',
    source: { object: 'erp_production_report', record: report.id!, line: report.id!, line_number: 0, document_number: report.report_number! },
  }] : []),
];
/** Writes the id and the number of a report into its rows, once it has them. */
export const nameRows = (rows: PostingRow[], { id, report_number }: { id: string; report_number?: string | null }) => {
  for (const { source } of rows) Object.assign(source, { record: id, document_number: report_number, line: source.line || id });
};

/** What comes in for whoever the order names, as `meantFor` takes it. */
export const goodsOfReport = ({ order: { sales_order_line, work_order_material, product, base_unit }, report, comesIn }: Plan, batch: Batch): Goods[] =>
  (comesIn ? [{ source: { sales_order_line, work_order_material, item: product, base_unit }, batch, quantity: whole(report.good_quantity) }] : []);

/** 116: what is missing of the materials, those of one item and warehouse together, and how many pieces the stock allows. */
const refuseMissing = async (ctx: Ctx, plan: Plan, taken: Taken[]) => {
  const places = new Map<string, { item: string; warehouse: string; asked: number; taken: number }>();
  for (const { item, warehouse, asked, taken: some } of taken) {
    const place = places.get(placeOf({ item, warehouse })) || { item, warehouse, asked: 0, taken: 0 };
    places.set(placeOf(place), { ...place, asked: place.asked + whole(asked), taken: place.taken + whole(some) });
  }
  const missing = [...places.values()].filter((place) => place.taken < place.asked);
  if (!missing.length) return;
  const names = await namesOf(ctx, missing.slice(0, 5));
  const reasons: Finding[] = names.map(({ item, warehouse, decimals }, i) => (
    { reason: 'item', params: { item, warehouse, asked: inDecimals(missing[i].asked, decimals), there: inDecimals(missing[i].taken, decimals) } }
  ));
  if (missing.length > 5) reasons.push({ reason: 'more', params: { count: String(missing.length - 5) } });
  throw { code: 'MATERIALS_MISSING', reasons, params: { pieces: inUnitOf(plan.product)(whole(piecesFor(plan, taken))) } };
};

/** What is checked once the goods are held. `taken` is what became of its rows, in the order of `takes`. */
export const refuseTaken = async (ctx: Ctx, plan: Plan, taken: Taken[]): Promise<void> => {
  if (plan.pieces && !plan.report.report_anyway) await refuseMissing(ctx, plan, taken);
  if (plan.isEmpty && !taken.some((some) => some.taken > 0)) throw plan.missing.nothing;
};

/**
 * What the report changes on its operation and on the materials it takes, as the records keep them. `taken` as for `refuseTaken`.
 */
export const changesOf = ({ operation, report, inspected_by, takes }: Plan, taken: Pick<Taken, 'taken' | 'used'>[]): Pick<OrderChanges, 'operations' | 'materials'> => {
  const plus = (field: 'good_quantity' | 'scrapped_quantity' | 'to_inspect_quantity', quantity: number) => fromWhole(whole(operation[field] || 0) + whole(quantity));
  return {
    operations: [{
      id: operation.id, good_quantity: plus('good_quantity', report.good_quantity), scrapped_quantity: plus('scrapped_quantity', report.scrapped_quantity),
      minutes_reported: Number(operation.minutes_reported || 0) + report.minutes,
      ...(inspected_by ? { to_inspect_quantity: plus('to_inspect_quantity', report.good_quantity) } : {}),
    }],
    materials: takes.flatMap(({ material }, i) => (!taken[i].taken ? [] : [{
      id: material.id, taken_quantity: fromWhole(whole(material.taken_quantity) + whole(taken[i].taken)),
      ...(taken[i].used ? { reserved_quantity: fromWhole(whole(material.reserved_quantity) - whole(taken[i].used)) } : {}),
    }])),
  };
};
/** The same on the records themselves, for `numbersOf`, or for the next report of the same receipt. */
export const applyChanges = ({ operations, materials }: Pick<Work, 'operations' | 'materials'>, changes: Pick<OrderChanges, 'operations' | 'materials'>): void => {
  for (const change of changes.operations) Object.assign(operations.find(({ id }) => id === change.id)!, change);
  for (const change of changes.materials) Object.assign(materials.find(({ id }) => id === change.id)!, change);
};

/** 129: what an hour costs now, for part 4C, by the ids of the reports. */
export const writeHourlyRates = async (ctx: Ctx, reports: { id: string; work_center: string | null }[]): Promise<void> => {
  const centers = await byId(ctx, 'erp_work_center', reports.map(({ work_center }) => work_center), ['hourly_rate']);
  await ctx.api.object('erp_production_report_cost').insert(reports.map(({ id, work_center }) => ({ report: id, hourly_rate: centers.get(work_center || '')?.hourly_rate ?? 0 })));
};
