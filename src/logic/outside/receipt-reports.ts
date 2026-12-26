import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx, Row } from '../context.js';
import type { GoodsLine } from '../goods/documents.js';
import { locksOf, meantFor, ordersOf, readGoodsFor, takeGoodsFor, type MeantFor, type NamedLine, type Naming } from '../goods/goods-for.js';
import type { OrderLine, TakenOrder } from '../goods/orders.js';
import { numbersOf, writeNumbers, type OrderChanges } from '../production/order-numbers.js';
import {
  applyChanges, batchOf, batchThere, changesOf, dateBatch, findBatch, goodsOfReport, holdBatches, nameRows, planOf, refuseTaken, rowsOfReport, writeHourlyRates, type Batch, type Entered, type Plan, type Work,
} from '../production/report-plan.js';
import { materialsOf, operationsOf, type WorkOrder } from '../production/work-orders.js';
import { inspectPieces } from '../quality/workshop/report.js';
import { fromWhole, whole } from '../quantities.js';
import { byId, inChunks, rowsById } from '../records.js';
import type { CheckedLine } from '../stock/lines.js';
import type { Lock, PostingRow, Taken } from '../stock/posting.js';
import { placeOf } from '../stock/reserved.js';
import { writeOnOrder } from './ordering.js';
import { sentChanges } from './sending.js';

/**
 * Rule 276 of docs/stages/05/design.md: posting a receipt makes and posts a production report for each of its lines for outside work. `post` (src/logic/goods/post-goods.ts) calls
 * these in this order. What a report is checked for, and what it moves, is in src/logic/production/report-plan.ts, the same as for a report from the workshop.
 */

/** The work orders of a receipt once they are held, with all operations by id, and the order lines and materials that what they make is for. */
export interface HeldWorks {
  works: Map<string, Work>;
  operations: Map<string, AppRecord<'erp_work_order_operation'>>;
  goodsFor: Map<string, NamedLine>;
}

const operationOf = (named: Map<string, OrderLine>, line: GoodsLine): string | null => named.get(line.order_line)?.work_order_operation || null;
const linksOf = (order: Row) => [order.sales_order_line || '', order.work_order_material || ''].join('|');

/** The operations that these order lines name, by id. */
const namedOperations = (ctx: Ctx, named: Map<string, OrderLine>) => byId(ctx, 'erp_work_order_operation', [...named.values()].map((line) => line.work_order_operation));

/** Refuses a line whose work order is not released, with the first of them. `reversing` when the receipt is taken back. */
const refuseNotReleased = (lines: GoodsLine[], named: Map<string, OrderLine>, { works, operations }: Pick<HeldWorks, 'works' | 'operations'>, document: string, reversing?: boolean) => {
  for (const line of lines) {
    const operation = operations.get(operationOf(named, line) || '');
    if (!operation) continue;
    const { order_number, status, first_released_at } = works.get(operation.work_order)!.order;
    if (status === 'released') continue;
    const reason = reversing ? 'reversing' : status !== 'draft' ? status : first_released_at ? undefined : 'never';
    throw { code: 'OUTSIDE_LINE_WORK_ORDER', ...(reason ? { reason } : {}), params: { line: String(line.line_number), order: order_number, document } };
  }
};

/**
 * Step 2 of the *Order of writes*, behind the purchase orders: the orders that the goods of the receipt are for, the work orders of its lines for outside work, and what these are made
 * for (rule 126 of stage 4). They are taken together, because orders of one kind are taken by id. `again` as for `untilHeld`.
 */
export const takeWithReports = async (
  ctx: Ctx, { lines, named, document, reversing }: { lines: GoodsLine[]; named: Map<string, OrderLine>; document: string; reversing?: boolean }, again: (document: string) => never,
): Promise<HeldWorks> => {
  const operations = await namedOperations(ctx, named);
  const goods = [...named.values()];
  if (!operations.size) return { works: new Map(), operations, goodsFor: await takeGoodsFor(ctx, goods) };
  const ids = [...new Set([...operations.values()].map(({ work_order }) => work_order))];
  const seen = await byId(ctx, 'erp_work_order', ids);
  let goodsFor;
  try {
    // One that is not released is not held, and refused below.
    goodsFor = await takeGoodsFor(ctx, goods, [...ordersOf(await readGoodsFor(ctx, [...seen.values()])), { object: 'erp_work_order', ids, states: ['released'] }]);
  } catch (refusal) {
    // Somebody has just deleted what one of them was made for.
    if ((refusal as { code?: string } | null)?.code === 'DOCUMENT_NOT_FOUND') again(document);
    throw refusal;
  }
  const works = await readWorks(ctx, ids);
  refuseNotReleased(lines, named, { works, operations }, document, reversing);
  for (const { order } of works.values()) if (linksOf(order) !== linksOf(seen.get(order.id)!)) again(document);
  // Read again: the numbers of a material may have changed while this one waited.
  for (const [id, line] of await readGoodsFor(ctx, [...works.values()].map(({ order }) => order as Naming))) goodsFor.set(id, line);
  return { works, operations, goodsFor };
};

const readWorks = async (ctx: Ctx, ids: string[]): Promise<Map<string, Work>> => {
  const orders = await rowsById(ctx, 'erp_work_order', ids);
  const works = new Map<string, Work>();
  for (const id of ids) works.set(id, { order: orders.get(id) as WorkOrder, materials: await materialsOf(ctx, id), operations: await operationsOf(ctx, id) });
  return works;
};

/** A receipt whose orders are taken. */
interface Receipt {
  document: Row;
  date: string;
  today: string;
  checked: CheckedLine<GoodsLine>[];
  /** The order lines, by id, and their orders. */
  named: Map<string, OrderLine>;
  orders: Map<string, TakenOrder>;
}
interface OneReport {
  line: GoodsLine;
  plan: Plan;
  batch: Batch;
  rows: PostingRow[];
}
/** The reports that a receipt makes: what they move in stock, for the posting routine, and what they make for somebody. */
export interface Reports {
  rows: PostingRow[];
  locks: Lock[];
  /** What is said of them: their numbers, and the batches whose expiry was replaced (rule 118). */
  answer: { reports?: string; batches?: string };
  list: OneReport[];
  works: Map<string, Work>;
  today: string;
  warehouse: string | null;
  supplier: string | null;
  goodsFor: Map<string, NamedLine>;
}
export const NO_REPORTS: Reports = { rows: [], locks: [], answer: {}, list: [], works: new Map(), today: '', warehouse: null, supplier: null, goodsFor: new Map() };

const copyOf = ({ order, materials, operations }: Work): Work => ({ order, materials: materials.map((material) => ({ ...material })), operations: operations.map((operation) => ({ ...operation })) });

/** What the lines report, by the first line of each work order, and in it by operation number: each is checked with what those before it bring and take. */
const plansOf = async (ctx: Ctx, { document, checked, named, date }: Receipt, { works, operations }: Pick<HeldWorks, 'works' | 'operations'>): Promise<{ line: GoodsLine; plan: Plan }[]> => {
  const wanted = checked.flatMap(({ line, item, base_quantity }) => {
    const seen = operations.get(operationOf(named, line) || '');
    // Of `works`, which are read when they are held: its number may have changed before.
    const operation = seen && works.get(seen.work_order)!.operations.find(({ id }) => id === seen.id)!;
    return operation ? [{ line, item, base_quantity, operation }] : [];
  });
  const turns = [...new Set(wanted.map(({ operation }) => operation.work_order))];
  wanted.sort((a, b) => turns.indexOf(a.operation.work_order) - turns.indexOf(b.operation.work_order) || a.operation.operation_number - b.operation.operation_number || a.line.line_number - b.line.line_number);
  const now = new Map([...works].map(([id, work]) => [id, copyOf(work)]));
  const plans: { line: GoodsLine; plan: Plan }[] = [];
  for (const { line, item, base_quantity, operation } of wanted) {
    const work = copyOf(now.get(operation.work_order)!);
    const params = { line: String(line.line_number), item: item.code };
    const entered: Entered = {
      work_order: operation.work_order, operation: operation.id, report_date: date, good_quantity: base_quantity, scrapped_quantity: line.scrapped_quantity, scrap_reason: line.scrap_reason as Entered['scrap_reason'],
      batch_number: line.batch_number, report_anyway: line.report_anyway === true, person: ctx.user!.id, receipt_line: line.id,
    };
    const plan = await planOf(ctx, entered, work, {
      minutes: 0, warehouse: document.warehouse || null,
      missing: { nothing: { code: 'OUTSIDE_LINE_EMPTY', params }, reason: { code: 'OUTSIDE_LINE_SCRAP_REASON', params: { line: params.line } } },
    });
    // Of pieces that are inspected first, Finish of the inspection brings the accepted ones into it (rule 211 of docs/stages/06-quality/design.md).
    if (plan.isLast && plan.report.good_quantity > 0 && !document.warehouse) throw { code: 'WAREHOUSE_MISSING', params: { document: document.receipt_number } };
    plans.push({ line, plan });
    // As if it got all that it asks for: when it gets less, there is nothing left for the next one either.
    applyChanges(now.get(operation.work_order)!, changesOf(plan, plan.takes.map(({ material, quantity }) => ({ taken: quantity, used: Math.min(quantity, Number(material.reserved_quantity || 0)) }))));
  }
  return plans;
};

/** Several rows of one material share what is reserved for it: each names what it asks for, and the last one the rest. */
const shareReserved = (rows: PostingRow[]) => {
  const next = new Map<string, PostingRow>();
  for (const row of [...rows].reverse()) {
    if (!row.up_to) continue;
    const later = next.get(row.source.line);
    next.set(row.source.line, { ...row });
    if (later) row.own = fromWhole(whole(row.own || 0) - whole(later.own || 0));
  }
};

const reportsOf = (receipt: Receipt, { works, goodsFor }: HeldWorks, list: Omit<OneReport, 'rows'>[]): Reports => {
  const all = list.map((one) => ({ ...one, rows: rowsOfReport(one.plan, one.batch) }));
  const rows = all.flatMap((one) => one.rows);
  shareReserved(rows);
  const warehouse: string | null = receipt.document.warehouse || null;
  return { rows, locks: all.flatMap(({ plan, batch }) => locksOf(goodsOfReport(plan, batch), warehouse!)), answer: {}, list: all, works, today: receipt.today, warehouse, supplier: receipt.document.supplier, goodsFor };
};

/** Before the transaction: the same from a first look, which makes the batches that are missing. What it answers says which balance rows there have to be. */
export const lookAtReports = async (ctx: Ctx, receipt: Receipt): Promise<Pick<Reports, 'rows' | 'locks'>> => {
  const operations = await namedOperations(ctx, receipt.named);
  if (!operations.size) return NO_REPORTS;
  const works = await readWorks(ctx, [...new Set([...operations.values()].map(({ work_order }) => work_order))]);
  refuseNotReleased(receipt.checked.map(({ line }) => line), receipt.named, { works, operations }, receipt.document.receipt_number);
  const list = [];
  for (const one of await plansOf(ctx, receipt, { works, operations })) list.push({ ...one, batch: await batchOf(ctx, one.plan) });
  return reportsOf(receipt, { works, operations, goodsFor: new Map() }, list);
};

/** Works out the reports, when all orders are held. Their `rows` and `locks` go behind the goods of the receipt, so that a report can take what came with it. */
export const outsideReports = async (ctx: Ctx, receipt: Receipt, held: HeldWorks): Promise<Reports> => {
  if (!held.works.size) return NO_REPORTS;
  const list = [];
  for (const one of await plansOf(ctx, receipt, held)) list.push({ ...one, batch: await batchThere(ctx, one.plan) });
  await holdBatches(ctx, list.map(({ batch }) => batch));
  return reportsOf(receipt, held, list);
};

/** What each report got of the materials, in the order of its rows. What there was is less what those before it have taken. */
const sharesOf = (list: OneReport[], taken: Taken[]): Taken[][] => {
  const gone = new Map<string, { taken: number; free: number }>();
  const goneFrom = (some: Taken) => gone.get(placeOf(some)) || { taken: 0, free: 0 };
  let at = 0;
  return list.map(({ plan }) => {
    const own = taken.slice(at, (at += plan.takes.length));
    const shares = own.map((some) => ({ ...some, there: fromWhole(whole(some.there) - goneFrom(some).taken), free: fromWhole(whole(some.free) - goneFrom(some).free) }));
    for (const some of own) {
      const before = goneFrom(some);
      gone.set(placeOf(some), { taken: before.taken + whole(some.taken), free: before.free + whole(some.taken) - whole(some.used) });
    }
    return shares;
  });
};

/** In `check` of the posting routine, after the order lines: the reports, the numbers of the work orders, *on order*. */
export const writeReports = async (ctx: Ctx, reports: Reports, taken: Taken[]): Promise<void> => {
  const { list, works, today, supplier } = reports;
  if (!list.length) return;
  const changes = new Map<string, Pick<OrderChanges, 'operations' | 'materials'>[]>([...works.keys()].map((id) => [id, []]));
  const shares = sharesOf(list, taken);
  const redated = new Set<string>();
  for (const [i, { plan, batch }] of list.entries()) {
    await refuseTaken(ctx, plan, shares[i]);
    if (batch && (await dateBatch(ctx, batch, plan))) redated.add(batch.batch_number);
    // On the records as they were read, one after the other, because only now it is known how much was taken.
    const work = works.get(plan.order.id)!;
    const operation = work.operations.find(({ id }) => id === plan.operation.id)!;
    const takes = plan.takes.map(({ material, quantity }) => ({ material: work.materials.find(({ id }) => id === material.id)!, quantity }));
    const change = changesOf({ ...plan, operation, takes }, shares[i]);
    applyChanges(work, change);
    changes.get(plan.order.id)!.push(change);
  }
  await writeOnOrder(ctx, {
    named: new Set(list.map(({ plan }) => plan.operation.id)), orders: new Map([...works].map(([id, { order }]) => [id, order])),
    operations: new Map([...works.values()].flatMap(({ operations }) => operations.map((operation) => [operation.id, operation] as const))),
  });

  // From their numbers on nobody else can enter a report until this transaction ends: the goods are held by then, as Report has it.
  for (const some of inChunks(list, 100)) {
    const saved = await ctx.api.object('erp_production_report').insert(some.map(({ plan: { report }, batch }) => ({ ...report, batch: batch && batch.id, status: 'posted' as const })));
    for (const [i, { line, plan, rows }] of some.entries()) {
      const { id, report_number } = saved[i];
      Object.assign(plan.report, { id, report_number });
      nameRows(rows, { id, report_number });
      await ctx.api.object('erp_purchase_receipt_line').update({ id: line.id, production_report: id });
    }
    await writeHourlyRates(ctx, some.map(({ plan }) => ({ id: plan.report.id!, work_center: plan.operation.work_center })));
  }
  for (const [id, { order, operations, materials }] of works) {
    const { decimals } = list.find(({ plan }) => plan.order.id === id)!.plan;
    const sent = await sentChanges(ctx, { order, operations });
    await writeNumbers(ctx, id, ...changes.get(id)!, { order: { last_posted_on: today }, operations: sent }, numbersOf({ order, operations, materials, decimals }));
  }
  for (const { plan, batch } of list) if (plan.inspected_by) await inspectPieces(ctx, { ...plan, inspected_by: plan.inspected_by, batch, supplier });
  reports.answer = { reports: list.map(({ plan }) => plan.report.report_number).join(', '), ...(redated.size ? { batches: [...redated].join(', ') } : {}) };
};

/**
 * What is reserved when the reports are written, for `toReserve`: `goods` are those of the receipt with what they are for, and behind them comes what the reports made (rule 126). The
 * reports have taken what was free, also of what came with them, so no more is reserved in such a place than is left there.
 */
export const meantAfter = async (ctx: Ctx, { list, today, warehouse, goodsFor }: Reports, goods: MeantFor[], taken: Taken[]): Promise<MeantFor[]> => {
  if (!list.length) return goods;
  const meant = [...goods];
  // With the batch as it is dated now, because nothing is reserved of one that has expired.
  for (const { plan } of list) meant.push(...meantFor(goodsOfReport(plan, await findBatch(ctx, plan)), goodsFor, warehouse, today));
  const left = new Map<string, number>();
  for (const some of taken) left.set(placeOf(some), (left.get(placeOf(some)) ?? whole(some.free)) - whole(some.taken) + whole(some.used));
  const lines = new Map<string, Row>();
  for (const object of new Set(meant.map(({ line }) => line.object))) for (const [id, line] of await rowsById(ctx, object, meant.map(({ line }) => line.id))) lines.set(id, line);
  const counts = new Map<string, NamedLine>();
  return meant.map((some) => {
    const place = placeOf({ item: some.line.item, warehouse: some.line.warehouse! });
    const quantity = left.has(place) ? Math.max(0, Math.min(some.quantity, left.get(place)!)) : some.quantity;
    if (left.has(place)) left.set(place, left.get(place)! - quantity);
    if (!counts.has(some.line.id)) counts.set(some.line.id, { ...some.line, ...lines.get(some.line.id) } as NamedLine);
    return { ...some, quantity, line: counts.get(some.line.id)! };
  });
};

/** Gives them the time of the receipt. */
export const stampReports = async (ctx: Ctx, { list }: Reports, posted_at: string): Promise<void> => {
  for (const some of inChunks(list, 100)) await ctx.api.object('erp_production_report').update({ posted_at }, { multi: true, where: { id: { $in: some.map(({ plan }) => plan.report.id!) } } });
};

/** What Post answers: `answer` is that of the goods, with their `outcome`, and the numbers of the reports come with it. The sentences are `RECEIVED_OUTCOMES`. */
export const withReports = ({ list, answer: said }: Reports, answer: Record<string, unknown>): Record<string, unknown> => {
  if (!list.length) return answer;
  // Pieces that are inspected at the operation wait like goods do (rule 211 of docs/stages/06-quality/design.md).
  const waiting = Number(answer.to_inspect || 0) + list.filter(({ plan }) => plan.inspected_by).length;
  const outcome = ['reported', ...(said.batches ? ['expiry'] : []), ...(waiting ? ['to_inspect'] : []), ...(answer.count_again ? ['count_again'] : [])].join('_and_');
  return { ...answer, ...said, ...(waiting ? { to_inspect: waiting } : {}), outcome };
};
