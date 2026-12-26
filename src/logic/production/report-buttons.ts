import type { AppRecord } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import { callerMay, type Ctx } from '../context.js';
import { dayText } from '../days.js';
import { afterRelease, meantFor, toRelease, writeReservations } from '../goods/goods-for.js';
import { takeDocument } from '../goods/orders.js';
import { refuseOutside, refuseReportOfReceipt } from '../outside/receiving.js';
import { refuseSentBefore, sentChanges } from '../outside/sending.js';
import { refuseUnseen } from '../pressed.js';
import { outWith, refuseLessThanOut } from '../quality/out-with-orders.js';
import { endPiecesOf } from '../quality/workshop/reversal.js';
import { fromWhole, whole } from '../quantities.js';
import { allOf, byId } from '../records.js';
import { countAgainAnswer, createMissingBalances, postRows, refuseFuture, refuseInactive, type PostingRow } from '../stock/posting.js';
import { takeWorkOrderAndMadeFor, untilHeld } from './made-for.js';
import { numbersOf, passedOn, processedAt, reportedOf, writeNumbers } from './order-numbers.js';
import { inUnitOf, postReport, reportedOne, type Entered } from './post-report.js';
import { takeWorkOrder, titleOf, type Operation } from './work-orders.js';

/** The buttons of an operation and of a production report: rules 114 to 120 of docs/stages/04/design.md. */
const mayDo = (ctx: Pick<Ctx, 'user'>, capability: string) => { if (!callerMay(ctx, capability)) throw { code: 'NOT_ALLOWED' }; };

/** One draft of a person at one operation (rule 119). */
const startedKey = (ctx: Pick<Ctx, 'user'>, operation: string) => operation + '|' + ctx.user!.id;

/** What the dialog of *Report* asks for. */
interface Report extends Pick<Entered, 'good_quantity' | 'scrapped_quantity' | 'scrap_reason' | 'minutes' | 'batch_number'> {
  done_by?: string | null;
  report_anyway?: boolean;
}

/** *Start*, rule 119. It holds the order, so that Finish, which deletes what was started, sees it or comes first. */
export const startOperation = async (_input: unknown, ctx: ActionContext<'erp_work_order_operation', unknown>) => {
  refuseUnseen(ctx);
  mayDo(ctx, 'erp_report_production');
  const { id: operation, work_order } = ctx.record;
  return ctx.api.transaction(async () => {
    const { order, operations } = await takeWorkOrder(ctx, work_order);
    await refuseOutside(ctx, await reportedOne(ctx, operation, order, operations), order);
    const started_key = startedKey(ctx, operation);
    const started = await ctx.api.object('erp_production_report').findOne({ where: { started_key, status: 'draft' } });
    if (started) return { outcome: 'started_before', report_number: started.report_number };
    const { id, report_number } = await ctx.api.object('erp_production_report').insert({
      work_order, operation, report_date: dayText(order.today), started_at: new Date().toISOString(), started_key, person: ctx.user!.id, status: 'draft',
    });
    return { id, report_number };
  }, { require: true });
};

/** *Report* on an operation. */
export const reportOperation = async (input: Report, ctx: ActionContext<'erp_work_order_operation', unknown>) => {
  refuseUnseen(ctx);
  mayDo(ctx, 'erp_report_production');
  const { id: operation, work_order } = ctx.record;
  const entered: Entered = {
    work_order, operation, good_quantity: input.good_quantity, scrapped_quantity: input.scrapped_quantity, scrap_reason: input.scrap_reason || null, minutes: input.minutes,
    batch_number: input.batch_number, done_by: String(input.done_by ?? '').trim() || null, report_anyway: input.report_anyway === true, person: ctx.user!.id,
  };
  /** The draft of Start, with what was entered now, or a new report. */
  const read = async (): Promise<Entered> => {
    const started = await ctx.api.object('erp_production_report').findOne({ where: { started_key: startedKey(ctx, operation), status: 'draft' } });
    return started ? { id: started.id, report_number: started.report_number, started_at: started.started_at, ...entered } : entered;
  };
  return postReport(ctx, {
    read,
    take: async () => {
      const report = await read();
      if (!report.id || (await takeDocument(ctx, 'erp_production_report', report.id, 'draft', 'posted'))) return report;
      // It was posted or stopped in the same instant.
      if (await ctx.api.object('erp_production_report').findOne({ where: { id: report.id } })) throw { code: 'ALREADY_POSTED', params: { document: report.report_number! } };
      return entered;
    },
  });
};

/** *Post* on a draft. "Own" is what somebody entered. The fields of the document are taken as they are saved, the pieces and minutes as `planOf` reads them. */
export const postDraftReport = async (_input: unknown, ctx: ActionContext<'erp_production_report', unknown>) => {
  refuseUnseen(ctx);
  mayDo(ctx, 'erp_report_production');
  const id = ctx.recordId;
  const read = async (): Promise<Entered> => {
    const report = await ctx.api.object('erp_production_report').findOne({ where: { id } });
    if (!report) throw { code: 'DOCUMENT_NOT_FOUND' };
    if (report.created_by !== ctx.user!.id) mayDo(ctx, 'erp_manage_production_reports');
    const { report_number, work_order, operation, report_date, good_quantity, scrapped_quantity, scrap_reason, minutes, started_at, batch_number, report_anyway } = report;
    return { id, report_number, work_order, operation, report_date, good_quantity, scrapped_quantity, scrap_reason, minutes, started_at, batch_number, report_anyway };
  };
  if (ctx.record.status !== 'draft') throw { code: 'ALREADY_POSTED', params: { document: ctx.record.report_number! } };
  return postReport(ctx, {
    read,
    take: async () => {
      const taken = await takeDocument(ctx, 'erp_production_report', id, 'draft', 'posted');
      const report = await read();
      if (!taken) throw { code: 'ALREADY_POSTED', params: { document: report.report_number! } };
      return report;
    },
  });
};

/** *Stop*, rule 119: whoever started it, or Production. */
export const stopWork = async (_input: unknown, ctx: ActionContext<'erp_production_report', unknown>) => {
  refuseUnseen(ctx);
  mayDo(ctx, 'erp_report_production');
  const id = ctx.recordId;
  return ctx.api.transaction(async () => {
    const taken = await takeDocument(ctx, 'erp_production_report', id, 'draft', 'draft');
    const report = await ctx.api.object('erp_production_report').findOne({ where: { id } });
    if (!report) throw { code: 'DOCUMENT_NOT_FOUND' };
    if (!taken) throw { code: 'ALREADY_POSTED', params: { document: report.report_number! } };
    if (!report.started_at) throw { code: 'NOT_STARTED', params: { operation: titleOf((await ctx.api.object('erp_work_order_operation').findOne({ where: { id: report.operation } })) as Operation) } };
    if (report.person !== ctx.user!.id && !callerMay(ctx, 'erp_manage_production_reports')) {
      const person = report.person && (await ctx.api.object('sys_user').findOne({ where: { id: report.person } }));
      throw { code: 'STARTED_BY_ANOTHER', params: { person: person?.name || '-' } };
    }
    await ctx.api.object('erp_production_report').delete({ where: { id } });
    return {};
  }, { require: true });
};

/**
 * *Reverse*, rule 120: takes back what the report's ledger rows say, and not what its pieces need. The reversal keeps the material's line on each row, so that what the
 * ledger has for a material is what was taken for it. What the report made for somebody gives up its reservation, as far as the goods are needed (126).
 */
export const reverseReport = async (input: { report_date?: string | null }, ctx: ActionContext<'erp_production_report', unknown>) => {
  refuseUnseen(ctx);
  mayDo(ctx, 'erp_manage_production_reports');
  const id = ctx.recordId;
  const ofReport = { source_object: 'erp_production_report', source_record: id };
  // Only the lock row of a product with batches may be missing. Pieces that were inspected can have come into several warehouses.
  const cameIn = await allOf(ctx, 'erp_stock_ledger', { ...ofReport, batch: { $ne: null }, quantity: { $gt: 0 } });
  await createMissingBalances(ctx, cameIn.map((row) => ({ ...row, quantity: -row.quantity! }) as unknown as PostingRow));
  return untilHeld(ctx, async (again) => {
    const taken = await takeDocument(ctx, 'erp_production_report', id, 'posted', 'reversed');
    const original = await ctx.api.object('erp_production_report').findOne({ where: { id } });
    if (!original) throw { code: 'DOCUMENT_NOT_FOUND' };
    const document = original.report_number!;
    if (!taken) throw { code: original.status === 'reversal' ? 'IS_A_REVERSAL' : original.status === 'draft' ? 'NOT_POSTED' : 'ALREADY_REVERSED', params: { document } };
    await refuseReportOfReceipt(ctx, original);
    const { order, operations, materials, goodsFor } = await takeWorkOrderAndMadeFor(ctx, original.work_order, again);

    const today = dayText(order.today);
    const document_date = dayText(original.report_date);
    const date = input.report_date ? dayText(input.report_date) : today;
    if (date < document_date) throw { code: 'REVERSED_TOO_EARLY', params: { document, document_date } };
    refuseFuture(date, today);

    // Each pass of inspected pieces adds a row, so there can be any number.
    const posted = (await allOf(ctx, 'erp_stock_ledger', ofReport)).sort((a, b) => a.source_line_number! - b.source_line_number!);
    // Rule 211: pieces that were inspected came in on the day they passed.
    const last = posted.map(({ ledger_date }) => dayText(ledger_date)).sort().pop() ?? document_date;
    if (date < last) throw { code: 'REVERSED_TOO_EARLY', reason: 'pieces', params: { document, document_date: last } };
    refuseInactive(await byId(ctx, 'erp_warehouse', posted.map(({ warehouse }) => warehouse), ['code', 'active']), 'reversing');
    const items = await byId(ctx, 'erp_item', [order.product, ...materials.map(({ item }) => item)], ['code', 'decimals']);

    // The first half of rule 115 and rule 113, for the order as it is without this report.
    const operation = operations.find((step) => step.id === original.operation)!;
    const reported = reportedOf(operations);
    // Good pieces that a decision scrapped since are among the scrapped ones of the operation.
    const ended = await endPiecesOf(ctx, original);
    const counts = {
      good_quantity: fromWhole(whole(operation.good_quantity) - whole(original.good_quantity) + ended.scrapped),
      scrapped_quantity: fromWhole(whole(operation.scrapped_quantity) - whole(original.scrapped_quantity) - ended.scrapped),
      minutes_reported: Number(operation.minutes_reported || 0) - Number(original.minutes || 0),
      ...(ended.to_inspect ? { to_inspect_quantity: fromWhole(whole(operation.to_inspect_quantity) - ended.to_inspect) } : {}),
      ...(ended.held ? { held_quantity: fromWhole(whole(operation.held_quantity) - ended.held) } : {}),
    };
    Object.assign(operation, counts);
    const next = reported[reported.indexOf(operation) + 1];
    if (next && processedAt(next) > passedOn(operation)) {
      const inWords = inUnitOf(items.get(order.product)!);
      const params = { document, operation: titleOf(next), before: titleOf(operation), processed: inWords(processedAt(next)), given: inWords(passedOn(operation)) };
      throw { code: 'MORE_THAN_GIVEN', reason: 'reversing', params };
    }
    await refuseSentBefore(ctx, original, { order, operations });
    const changed: { id: string; taken_quantity: number }[] = [];
    for (const { source_line, quantity } of posted.filter((row) => row.quantity! < 0)) {
      const material = materials.find((line) => line.id === source_line)!;
      const taken_quantity = fromWhole(whole(material.taken_quantity) + whole(quantity));
      if (whole(material.issued_quantity || 0) + whole(taken_quantity) < whole(material.returned_quantity || 0))
        throw { code: 'LESS_USED_THAN_ZERO', reason: 'reversing', params: { document, line: String(material.line_number), item: items.get(material.item)!.code, order: order.order_number } };
      material.taken_quantity = taken_quantity;
      changed.push({ id: material.id, taken_quantity });
    }
    // Rule 214 of stage 6: the order still has used what holds have out with it.
    const { out } = changed.length ? await outWith(ctx, order.id) : { out: [] };
    for (const { id: named } of out.length ? changed : []) {
      const material = materials.find((line) => line.id === named)!;
      const used = whole(material.issued_quantity || 0) + whole(material.taken_quantity) - whole(material.returned_quantity || 0);
      refuseLessThanOut(out.filter((one) => one.material === named), used, items.get(material.item)!, { document, order: order.order_number });
    }

    const rows = posted.map((row) => ({
      item: row.item, warehouse: row.warehouse, batch: row.batch, quantity: -row.quantity!, unit: row.unit, date, reason: row.reason, reverses: { id: row.id, posted_at: row.posted_at },
      source: { object: 'erp_production_report', line: row.source_line === id ? null : row.source_line, line_number: row.source_line_number },
    })) as unknown as PostingRow[]; // the rest of their `source` is written with the reversal
    const made = posted.filter(({ quantity }) => quantity! > 0);
    const batches = await byId(ctx, 'erp_batch', made.map(({ batch }) => batch), ['expires_on', 'blocked_since']);
    const source = { sales_order_line: order.sales_order_line, work_order_material: order.work_order_material, item: order.product, base_unit: order.base_unit };
    const meant = made.flatMap((row) => meantFor([{ source, batch: batches.get(row.batch!) || null, quantity: whole(row.quantity) }], goodsFor, row.warehouse, today));
    const given = toRelease(meant);
    let reversal!: AppRecord<'erp_production_report'>;
    const overtaken = await postRows(ctx, {
      today, date, rows, releases: given,
      // The reversal is written last: from its number on nobody else can enter a report until this transaction ends.
      check: async () => {
        const decimals = new Map([...items].map(([item, { decimals }]) => [item, Number(decimals)]));
        const sent = await sentChanges(ctx, { order, operations });
        await writeNumbers(ctx, order.id, { operations: [{ id: operation.id, ...counts }], materials: changed, order: { last_posted_on: today } }, { operations: sent }, numbersOf({ order, operations, materials, decimals }));
        await writeReservations(ctx, afterRelease(meant, given));
        const { work_order, good_quantity, scrapped_quantity, scrap_reason, minutes, done_by, batch_number, batch, report_anyway, note, product, base_unit, product_warehouse, receipt_line } = original;
        reversal = await ctx.api.object('erp_production_report').insert({
          status: 'reversal', reverses: id, report_date: date, person: ctx.user!.id,
          work_order, operation: operation.id, good_quantity, scrapped_quantity, scrap_reason, minutes, done_by, batch_number, batch, report_anyway, note, product, base_unit, product_warehouse, receipt_line,
        });
        for (const { source } of rows) Object.assign(source, { record: reversal.id, line: source.line || reversal.id, document_number: reversal.report_number });
      },
      atPosting: async (posted_at) => { await ctx.api.object('erp_production_report').update({ id: reversal.id, posted_at }); },
    });
    return { id: reversal.id, report_number: reversal.report_number, ...(await countAgainAnswer(ctx, overtaken)) };
  });
};
