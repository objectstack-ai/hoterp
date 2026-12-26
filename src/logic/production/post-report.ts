import type { Ctx } from '../context.js';
import { dayText } from '../days.js';
import { locksOf, meantFor, toReserve, writeReservations } from '../goods/goods-for.js';
import { refuseOutside } from '../outside/receiving.js';
import { sentChanges } from '../outside/sending.js';
import { inspectPieces } from '../quality/workshop/report.js';
import { countAgainAnswer, createMissingBalances, postRows } from '../stock/posting.js';
import { takeWorkOrderAndMadeFor, untilHeld } from './made-for.js';
import { numbersOf, reportedOf, writeNumbers } from './order-numbers.js';
import {
  applyChanges, batchOf, batchThere, changesOf, dateBatch, findBatch, goodsOfReport, holdBatches, nameRows, planOf, refuseTaken, reportedOne, rowsOfReport, writeHourlyRates, type Entered, type Replaced, type Work,
} from './report-plan.js';
import { materialsOf, operationsOf, refuseNotReleased, type WorkOrder } from './work-orders.js';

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
const MISSING = { nothing: { code: 'REPORT_IS_EMPTY' }, reason: { code: 'SCRAP_REASON_MISSING' } };

/** What is posted for an operation that is done in the house. */
const planOfReport = async (ctx: Ctx, entered: Entered, work: Work) => {
  const { order, operations } = work;
  refuseOutside(await reportedOne(ctx, entered.operation, order, operations), order);
  const minutes = minutesOf(entered);
  if (!(Number.isInteger(minutes) && minutes >= 0)) throw { code: 'MINUTES_NOT_POSSIBLE', params: { minutes: String(minutes) } };
  return planOf(ctx, entered, work, { minutes, warehouse: order.product_warehouse, missing: MISSING });
};

export const postReport = async (ctx: Ctx, { read, take }: { read(): Promise<Entered>; take(): Promise<Entered> }) => {
  // Goods that come in may need a balance row and a batch, which are made before the transaction. A report that is refused gets none.
  const seen = await read();
  const seenOperations = await operationsOf(ctx, seen.work_order);
  if (Number(seen.good_quantity) > 0 && reportedOf(seenOperations).pop()?.id === seen.operation) {
    const order = (await ctx.api.object('erp_work_order').findOne({ where: { id: seen.work_order } })) as WorkOrder;
    refuseNotReleased(order);
    const plan = await planOfReport(ctx, seen, { order, materials: await materialsOf(ctx, order.id), operations: seenOperations });
    const batch = await batchOf(ctx, plan);
    await createMissingBalances(ctx, plan.comesIn ? rowsOfReport(plan, batch).slice(-1) : [], locksOf(goodsOfReport(plan, batch), order.product_warehouse!));
  }

  return untilHeld(ctx, async (again) => {
    // 1. The report itself, 2. its order, and the one it is made for.
    const entered = await take();
    const { goodsFor, ...held } = await takeWorkOrderAndMadeFor(ctx, entered.work_order, again);
    const plan = await planOfReport(ctx, entered, held);
    const { order, operation, operations, materials, report, decimals } = plan;
    const batch = await batchThere(ctx, plan);
    const today = dayText(order.today);
    const rows = rowsOfReport(plan, batch);
    const { id: _id, report_number: _number, ...fields } = report;
    Object.assign(fields, { batch: batch && batch.id, started_key: null });
    let replaced: Replaced | undefined;
    let inspection: string | undefined;
    await holdBatches(ctx, [batch]);
    // 3. The balances, 4. what reads the ledger, 5. the order and the ledger rows.
    const overtaken = await postRows(ctx, {
      today, date: report.report_date, rows, locks: locksOf(goodsOfReport(plan, batch), order.product_warehouse!),
      check: async (balances, taken) => {
        await refuseTaken(ctx, plan, taken);
        if (batch) replaced = await dateBatch(ctx, batch, plan);
        const changes = changesOf(plan, taken);
        applyChanges(plan, changes);
        const sent = await sentChanges(ctx, { order, operations });
        await writeNumbers(ctx, order.id, { ...changes, order: { last_posted_on: today } }, { operations: sent }, numbersOf({ order, operations, materials, decimals }));
        // With the batch as it is dated now, because nothing is reserved of one that has expired.
        await writeReservations(ctx, toReserve(meantFor(goodsOfReport(plan, await findBatch(ctx, plan)), goodsFor, order.product_warehouse, today)));
        if (!report.id) {
          const { id, report_number } = await ctx.api.object('erp_production_report').insert({ ...fields, status: 'posted' });
          Object.assign(report, { id, report_number });
          nameRows(rows, { id, report_number });
        }
        await writeHourlyRates(ctx, [{ id: report.id!, work_center: operation.work_center }]);
        if (plan.inspected_by) inspection = await inspectPieces(ctx, { ...plan, inspected_by: plan.inspected_by, batch });
      },
      atPosting: async (posted_at) => { await ctx.api.object('erp_production_report').update({ id: report.id!, ...(entered.id ? fields : {}), posted_at }); },
    });
    const recount = await countAgainAnswer(ctx, overtaken);
    const told = [...(inspection ? ['to_inspect'] : []), ...(recount.outcome ? [recount.outcome] : []), ...(replaced ? ['expiry'] : [])];
    return { id: report.id, report_number: report.report_number, ...recount, ...replaced, ...(inspection ? { inspection } : {}), ...(told.length ? { outcome: told.join('_and_') } : {}) };
  });
};
