import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx } from '../context.js';
import type { Goods } from '../goods/goods-for.js';
import { refuseSentBefore } from '../outside/sending.js';
import { outWith, refuseLessThanOut } from '../quality/out-with-orders.js';
import { endPiecesOf } from '../quality/workshop/reversal.js';
import { fromWhole, whole } from '../quantities.js';
import type { PostingRow } from '../stock/posting.js';
import { passedOn, processedAt, reportedOf, type OrderChanges } from './order-numbers.js';
import { applyChanges, inUnitOf, type Work } from './report-plan.js';
import { titleOf } from './work-orders.js';

/**
 * Rule 120 of docs/stages/04/design.md: what the reversal of one report is checked for, moves and changes. For *Reverse* on a report, and for that of the receipt that made it (rule
 * 277 of docs/stages/05/design.md).
 *
 * It takes back what the report's ledger rows say, and not what its pieces need. The reversal keeps the material's line on each row, so that what the ledger has for a
 * material is what was taken for it.
 */

type Report = AppRecord<'erp_production_report'>;
type LedgerRow = AppRecord<'erp_stock_ledger'>;
/** One report that goes back. `rows` get the id and number of the reversal from `nameRows`. */
export interface ReportBack {
  original: Report;
  rows: PostingRow[];
  changes: Pick<OrderChanges, 'operations' | 'materials'>;
  /** What the report had brought into stock, by ledger row. */
  made: LedgerRow[];
}

/**
 * The first half of rule 115 and rule 113, for the order as it is without this report. `work` has the numbers as they are when the reports that go back before it are gone, and gets
 * those without this one. `posted` are the ledger rows of the report, and `document` is what the user reverses.
 */
export const takeBack = async (
  ctx: Ctx, { original, posted, work, items, document, date }: {
    original: Report; posted: LedgerRow[]; work: Work; items: Map<string, Pick<AppRecord<'erp_item'>, 'code' | 'decimals'>>; document: string; date: string;
  },
): Promise<ReportBack> => {
  const { order, operations, materials } = work;
  const operation = operations.find((step) => step.id === original.operation)!;
  const reported = reportedOf(operations);
  // Good pieces that a decision scrapped since are among the scrapped ones of the operation.
  const ended = await endPiecesOf(ctx, original);
  applyChanges(work, { materials: [], operations: [{
    id: operation.id,
    good_quantity: fromWhole(whole(operation.good_quantity) - whole(original.good_quantity) + ended.scrapped),
    scrapped_quantity: fromWhole(whole(operation.scrapped_quantity) - whole(original.scrapped_quantity) - ended.scrapped),
    minutes_reported: Number(operation.minutes_reported || 0) - Number(original.minutes || 0),
    ...(ended.to_inspect ? { to_inspect_quantity: fromWhole(whole(operation.to_inspect_quantity) - ended.to_inspect) } : {}),
    ...(ended.held ? { held_quantity: fromWhole(whole(operation.held_quantity) - ended.held) } : {}),
  }] });
  const next = reported[reported.indexOf(operation) + 1];
  if (next && processedAt(next) > passedOn(operation)) {
    const inWords = inUnitOf(items.get(order.product)!);
    const params = { document, operation: titleOf(next), before: titleOf(operation), processed: inWords(processedAt(next)), given: inWords(passedOn(operation)) };
    throw { code: 'MORE_THAN_GIVEN', reason: 'reversing', params };
  }
  await refuseSentBefore(ctx, original, { order, operations });
  // By material: what was taken from several shelves has a row for each.
  const back = new Map<string, OrderChanges['materials'][number]>();
  for (const { source_line, quantity } of posted.filter((row) => row.quantity! < 0)) {
    const material = materials.find((line) => line.id === source_line)!;
    const taken_quantity = fromWhole(whole(material.taken_quantity) + whole(quantity));
    if (whole(material.issued_quantity || 0) + whole(taken_quantity) < whole(material.returned_quantity || 0))
      throw { code: 'LESS_USED_THAN_ZERO', reason: 'reversing', params: { document, line: String(material.line_number), item: items.get(material.item)!.code, order: order.order_number } };
    material.taken_quantity = taken_quantity;
    back.set(material.id, { id: material.id, taken_quantity });
  }
  const changed = [...back.values()];
  // Rule 214 of docs/stages/06-quality/design.md: the order still has used what holds have out with it. Not by batch, because a material kept in batches is never taken by a report.
  const { out } = changed.length ? await outWith(ctx, order.id) : { out: [] };
  for (const { id } of out.length ? changed : []) {
    const material = materials.find((line) => line.id === id)!;
    const used = whole(material.issued_quantity || 0) + whole(material.taken_quantity) - whole(material.returned_quantity || 0);
    refuseLessThanOut(out.filter((one) => one.material === id), used, items.get(material.item)!, { document, order: order.order_number });
  }
  const { id, good_quantity, scrapped_quantity, minutes_reported, to_inspect_quantity, held_quantity } = operation;
  return {
    original, made: posted.filter(({ quantity }) => quantity! > 0),
    changes: { materials: changed, operations: [{
      id, good_quantity, scrapped_quantity, minutes_reported, ...(ended.to_inspect ? { to_inspect_quantity } : {}), ...(ended.held ? { held_quantity } : {}),
    }] },
    rows: posted.map((row) => ({
      item: row.item, warehouse: row.warehouse, batch: row.batch, shelf: row.shelf, quantity: -row.quantity!, unit: row.unit, date, reason: row.reason, reverses: { id: row.id, posted_at: row.posted_at },
      source: { object: 'erp_production_report', line: row.source_line === original.id ? null : row.source_line, line_number: row.source_line_number },
    })) as unknown as PostingRow[], // the rest of their `source` is written with the reversal
  };
};

/** What it had made for somebody gives up its reservation, as far as the goods are needed (rule 126): one entry for each ledger row, with its warehouse, for `meantFor`. */
export const goodsOfBack = ({ made }: ReportBack, { order }: Work, batches: Map<string, AppRecord<'erp_batch'>>): (Goods & { warehouse: string })[] => {
  const { sales_order_line, work_order_material, product, base_unit } = order;
  return made.map((row) => ({ source: { sales_order_line, work_order_material, item: product, base_unit }, batch: batches.get(row.batch!) || null, quantity: whole(row.quantity), warehouse: row.warehouse }));
};

/** The reversal, as it is inserted. It is posted, and says what the original said. */
export const reversalOf = (original: Report, report_date: string, person: string) => {
  const {
    work_order, operation, good_quantity, scrapped_quantity, scrap_reason, minutes, done_by, batch_number, batch, report_anyway, note, product, base_unit, product_warehouse, receipt_line,
  } = original;
  return {
    status: 'reversal' as const, reverses: original.id, report_date, person,
    work_order, operation, good_quantity, scrapped_quantity, scrap_reason, minutes, done_by, batch_number, batch, report_anyway, note, product, base_unit, product_warehouse, receipt_line,
  };
};
