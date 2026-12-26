import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx } from '../context.js';
import { dayText } from '../days.js';
import { locksOf, meantFor, toReserve, writeReservations } from '../goods/goods-for.js';
import { refuseOutside } from '../outside/receiving.js';
import { sentChanges } from '../outside/sending.js';
import { fromWhole, inDecimals, whole } from '../quantities.js';
import { byId } from '../records.js';
import { inspectPieces, planForPieces } from '../quality/workshop/report.js';
import type { Finding } from '../refusals.js';
import { namesOf } from '../stock/names.js';
import { countAgainAnswer, createMissingBalances, postRows, refuseFuture, refuseInactive, type PostingRow, type Taken } from '../stock/posting.js';
import { placeOf } from '../stock/reserved.js';
import { takeWorkOrderAndMadeFor, untilHeld } from './made-for.js';
import { numbersOf, passedOn, processedAt, reportedOf, scrappedFrom, writeNumbers } from './order-numbers.js';
import { piecesFor, rowsOfTaken, whatReportTakes } from './report-takes.js';
import { checkPieces } from './reports-as-saved.js';
import { materialsOf, operationsOf, refuseNotReleased, takeWorkOrder, titleOf, type Material, type Operation, type WorkOrder } from './work-orders.js';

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
}
type Held = Awaited<ReturnType<typeof takeWorkOrder>>;
type Plan = Awaited<ReturnType<typeof planOf>>;
type Batch = AppRecord<'erp_batch'> | null;

/** A count of an item in its decimals, to show to a person. */
export const inUnitOf = (item: { decimals: unknown }) => (count: number) => inDecimals(count, Number(item.decimals));

/** The operation of an order that is reported (rule 114). */
export const reportedOne = async (ctx: Ctx, id: string, order: WorkOrder, operations: Operation[]): Promise<Operation> => {
  const operation = operations.find((step) => step.id === id);
  if (operation && operation.reported) return operation;
  const other = operation || (await ctx.api.object('erp_work_order_operation').findOne({ where: { id } }));
  if (!other) throw { code: 'DOCUMENT_NOT_FOUND' };
  throw { code: 'OPERATION_NOT_REPORTED', ...(operation ? {} : { reason: 'other_order' }), params: { operation: titleOf(other as Operation), order: order.order_number } };
};

/**
 * Rules 114 to 118: posts one report. `read` answers the report as it is now, `take` does step 1 of the *Order of writes* in the transaction and answers it again.
 * What the report makes for a line of a sales order or for another order's material is reserved for that (rule 126), so the orders of those are held too.
 * One without an `id` is made here, once the goods are held and the numbers written: from its number on nobody else can enter a report until the transaction ends, and a reversal takes its
 * number after the goods too, so that the two never wait for each other.
 */

/** Minutes that are left empty are the time since Start, half a minute rounded up. */
const minutesOf = ({ minutes, started_at }: Pick<Entered, 'minutes' | 'started_at'>) => {
  if (minutes != null && minutes !== '') return Number(minutes);
  if (!started_at) return 0;
  const since = Math.max(0, Math.floor((Date.now() - new Date(started_at).getTime()) / 60000 + 0.5));
  if (since > 720) throw { code: 'MINUTES_NOT_POSSIBLE', reason: 'too_long', params: { minutes: String(since) } };
  return since;
};

/** Checks all that needs no stock, and answers what is to be posted. */
const planOf = async (ctx: Ctx, entered: Entered, { order, materials, operations }: Held) => {
  const operation = await reportedOne(ctx, entered.operation, order, operations);
  await refuseOutside(ctx, operation, order);
  const reported = reportedOf(operations);
  const at = reported.indexOf(operation);
  const isLast = at === reported.length - 1;
  const items = await byId(ctx, 'erp_item', [order.product, ...materials.map(({ item }) => item)], ['code', 'decimals', 'batch_tracked', 'shelf_life_days']);
  const decimals = new Map([...items].map(([id, item]) => [id, Number(item.decimals)]));
  const product = items.get(order.product)!;
  const inWords = inUnitOf(product);

  const report = {
    ...entered, product: order.product, base_unit: order.base_unit, minutes: minutesOf(entered), report_date: dayText(entered.report_date || order.today),
    good_quantity: Number(entered.good_quantity || 0), scrapped_quantity: Number(entered.scrapped_quantity || 0), scrap_reason: entered.scrap_reason, batch_number: String(entered.batch_number ?? '').trim() || null,
    product_warehouse: null as string | null,
  };
  checkPieces(product, report.good_quantity, report.scrapped_quantity);
  const good = whole(report.good_quantity);
  const pieces = good + whole(report.scrapped_quantity);
  if (!(Number.isInteger(report.minutes) && report.minutes >= 0)) throw { code: 'MINUTES_NOT_POSSIBLE', params: { minutes: String(report.minutes) } };
  if (pieces === good) report.scrap_reason = null;
  else if (!report.scrap_reason) throw { code: 'SCRAP_REASON_MISSING' };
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
    const step = BigInt(10 ** (5 - decimals.get(order.product)!));
    const allowed = (BigInt(whole(order.to_make_quantity)) * BigInt(whole(100) + whole(order.may_exceed_percent || 0))) / BigInt(whole(100));
    const wanted = Number((allowed / step) * step) + scrappedFrom(operation, reported, true) - whole(operation.good_quantity);
    if (good > wanted) throw { code: 'MORE_THAN_WANTED', params: { operation: titleOf(operation), order: order.order_number, good: inWords(good), most: inWords(Math.max(0, wanted)) } };
  }

  const now = { order, operation, operations, materials, report, decimals };
  const takes = whatReportTakes(now);
  // 114: nothing was made and nobody worked, but what is owed can still be taken.
  const isEmpty = !pieces && !report.minutes;
  if (isEmpty && !takes.length) throw { code: 'REPORT_IS_EMPTY' };
  // 202 and 211 of docs/stages/06-quality/design.md: pieces that are inspected come into stock when they pass.
  const inspected_by = good > 0 ? await planForPieces(ctx, { order, operation, isLast }) : null;
  const comesIn = isLast && good > 0 && !inspected_by;
  report.product_warehouse = comesIn ? order.product_warehouse : null;
  refuseInactive(await byId(ctx, 'erp_warehouse', [...takes.map(({ material }) => material.warehouse), report.product_warehouse], ['code', 'active']));
  refuseFuture(report.report_date, dayText(order.today));
  return { ...now, product, pieces, takes, isEmpty, comesIn, inspected_by, batch_number: isLast && good > 0 && product.batch_tracked ? report.batch_number || order.order_number : null };
};

/** 118: the batch that a report goes into. */
const findBatch = async (ctx: Ctx, { order, batch_number }: Pick<Plan, 'order' | 'batch_number'>) => (batch_number ? ctx.api.object('erp_batch').findOne({ where: { item: order.product, batch_number } }) : null);

/** The same, made when there is none. Before the transaction, because in it PostgreSQL would not go on once somebody else's batch was faster. */
const batchOf = async (ctx: Ctx, plan: Plan) => {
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

/**
 * 118: a batch of which nothing is in the ledger, or nothing that was not reversed, and that no other report in force names, is dated as if it were new. Answers the expiry that
 * this replaced. The batch is held, because another order may report into it, from another warehouse.
 */
const dateBatch = async (ctx: Ctx, batch: AppRecord<'erp_batch'>, { order, product, report }: Plan) => {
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

export const postReport = async (ctx: Ctx, { read, take }: { read(): Promise<Entered>; take(): Promise<Entered> }) => {
  const madeRow = ({ order, report }: Plan, batch: Batch): PostingRow => ({
    item: order.product, warehouse: report.product_warehouse!, batch: batch && batch.id, quantity: report.good_quantity, unit: order.base_unit, date: report.report_date, reason: 'made',
    source: { object: 'erp_production_report', record: report.id!, line: report.id!, line_number: 0, document_number: report.report_number! },
  });
  /** What comes in for whoever the order names, as `meantFor` takes it. */
  const goodsOf = ({ order: { sales_order_line, work_order_material, product, base_unit }, report, comesIn }: Plan, batch: Batch) =>
    (comesIn ? [{ source: { sales_order_line, work_order_material, item: product, base_unit }, batch, quantity: whole(report.good_quantity) }] : []);
  // Goods that come in may need a balance row and a batch, which are made before the transaction. A report that is refused gets none.
  const seen = await read();
  const seenOperations = await operationsOf(ctx, seen.work_order);
  if (Number(seen.good_quantity) > 0 && reportedOf(seenOperations).pop()?.id === seen.operation) {
    const order = (await ctx.api.object('erp_work_order').findOne({ where: { id: seen.work_order } })) as WorkOrder;
    refuseNotReleased(order);
    const plan = await planOf(ctx, seen, { order, materials: await materialsOf(ctx, order.id), operations: seenOperations });
    const batch = await batchOf(ctx, plan);
    await createMissingBalances(ctx, plan.comesIn ? [madeRow(plan, batch)] : [], locksOf(goodsOf(plan, batch), order.product_warehouse!));
  }

  return untilHeld(ctx, async (again) => {
    // 1. The report itself, 2. its order, and the one it is made for.
    const entered = await take();
    const { goodsFor, ...held } = await takeWorkOrderAndMadeFor(ctx, entered.work_order, again);
    const plan = await planOf(ctx, entered, held);
    const { order, operation, operations, materials, report, decimals, takes, comesIn } = plan;
    const batch = await findBatch(ctx, plan);
    // Its draft or its order was changed in the same instant, so that it needs a batch only now.
    if (plan.batch_number && !batch) throw { code: 'DOCUMENT_BUSY', params: { document: plan.batch_number } };
    const today = dayText(order.today);
    const rows = [...rowsOfTaken(takes, { ...report, date: report.report_date }), ...(comesIn ? [madeRow(plan, batch)] : [])];
    const { id: _id, report_number: _number, ...fields } = report;
    Object.assign(fields, { batch: batch && batch.id, started_key: null });
    let replaced: Awaited<ReturnType<typeof dateBatch>>;
    let inspection: string | undefined;
    // The batch before its balance rows, in the order that Block Batch has (docs/stages/06-quality/design.md, *Order of writes*). Held first, it can be dated last.
    if (batch) await ctx.api.object('erp_batch').update({ batch_number: batch.batch_number }, { multi: true, where: { id: batch.id } });
    // 3. The balances, 4. what reads the ledger, 5. the order and the ledger rows.
    const overtaken = await postRows(ctx, {
      today, date: report.report_date, rows, locks: locksOf(goodsOf(plan, batch), order.product_warehouse!),
      check: async (balances, taken) => {
        if (plan.pieces && !report.report_anyway) await refuseMissing(ctx, plan, taken);
        if (plan.isEmpty && !taken.some((some) => some.taken > 0)) throw { code: 'REPORT_IS_EMPTY' };
        if (batch) replaced = await dateBatch(ctx, batch, plan);
        const counts = {
          good_quantity: fromWhole(whole(operation.good_quantity) + whole(report.good_quantity)),
          scrapped_quantity: fromWhole(whole(operation.scrapped_quantity) + whole(report.scrapped_quantity)),
          minutes_reported: Number(operation.minutes_reported || 0) + report.minutes,
          ...(plan.inspected_by ? { to_inspect_quantity: fromWhole(whole(operation.to_inspect_quantity || 0) + whole(report.good_quantity)) } : {}),
        };
        Object.assign(operation, counts);
        const changed: (Partial<Material> & { id: string })[] = takes.flatMap(({ material }, i) => {
          if (!taken[i].taken) return [];
          const now = {
            taken_quantity: fromWhole(whole(material.taken_quantity) + whole(taken[i].taken)),
            ...(taken[i].used ? { reserved_quantity: fromWhole(whole(material.reserved_quantity) - whole(taken[i].used)) } : {}),
          };
          Object.assign(material, now);
          return [{ id: material.id, ...now }];
        });
        const sent = await sentChanges(ctx, { order, operations });
        await writeNumbers(ctx, order.id, { operations: [{ id: operation.id, ...counts }], materials: changed, order: { last_posted_on: today } }, { operations: sent }, numbersOf({ order, operations, materials, decimals }));
        // With the batch as it is dated now, because nothing is reserved of one that has expired.
        await writeReservations(ctx, toReserve(meantFor(goodsOf(plan, await findBatch(ctx, plan)), goodsFor, order.product_warehouse, today)));
        if (!report.id) {
          const { id, report_number } = await ctx.api.object('erp_production_report').insert({ ...fields, status: 'posted' });
          Object.assign(report, { id, report_number });
          for (const { source } of rows) Object.assign(source, { record: id, document_number: report_number, line: source.line || id });
        }
        // 129: what an hour costs now, for part 4C.
        const center = operation.work_center && (await ctx.api.object('erp_work_center').findOne({ where: { id: operation.work_center } }));
        await ctx.api.object('erp_production_report_cost').insert({ report: report.id, hourly_rate: (center || undefined)?.hourly_rate ?? 0 });
        if (plan.inspected_by) inspection = await inspectPieces(ctx, { ...plan, inspected_by: plan.inspected_by, batch });
      },
      atPosting: async (posted_at) => { await ctx.api.object('erp_production_report').update({ id: report.id!, ...(entered.id ? fields : {}), posted_at }); },
    });
    const recount = await countAgainAnswer(ctx, overtaken);
    const told = [...(inspection ? ['to_inspect'] : []), ...(recount.outcome ? [recount.outcome] : []), ...(replaced ? ['expiry'] : [])];
    return { id: report.id, report_number: report.report_number, ...recount, ...replaced, ...(inspection ? { inspection } : {}), ...(told.length ? { outcome: told.join('_and_') } : {}) };
  });
};
