import type { AppRecord } from '@objectstack/spec/data';
import { callerMay, rowsOf, type Ctx } from '../context.js';
import { dayText } from '../days.js';
import { baseQuantity, whole } from '../quantities.js';
import { byId, inChunks } from '../records.js';
import { LEAVES_UNUSED, refuseBlocked } from './posting.js';

/**
 * What the lines of every document that moves stock are checked for before anything is written: rules 1, 2, 10, 11, 15 and 16 of
 * docs/stages/01/design.md, and rule 215 of docs/stages/06-quality/design.md.
 *
 * ```ts
 * const lines = await linesToPost(ctx, 'erp_stock_movement_line', { stock_movement: id }, document); // rule 10
 * const checked = await checkLines(ctx, lines, { date, today, reason, issue: true });                // rules 1, 2, 11, 15, 16, 215
 * ```
 *
 * The action declares `...LINE_REFUSALS, ...POSTING_REFUSALS` for them. They refuse the first thing that is wrong, in the order of the lines. Read what they are given after the document's status has changed
 * (step 2 of the order of writes).
 */

/** A line of a movement, a receipt, a delivery or an issue. */
export interface LineToCheck {
  id: string;
  line_number: number;
  item: string;
  batch?: string | null;
  quantity: number;
  unit?: string | null;
  base_units_per_unit?: number | null;
}

interface DocumentOfLines<Line extends LineToCheck> {
  date: string;
  today: string;
  /** One of the ledger's reasons. Rules 16 and 215 let *scrap* and *returned to supplier* pass. */
  reason: string;
  /** Whether goods leave the company: rules 16 and 215 are about an issue and not about a transfer. */
  issue?: boolean;
  /** Whether an inactive item is refused, as rule 11 has it for a receipt. */
  activeItems?: boolean;
  /** Which lines may have no quantity: one of outside work that has only scrapped pieces (rule 276 of docs/stages/05/design.md). */
  mayBeZero?: (line: Line) => boolean;
  /** Whether the document *corrects* another one. Its lines say what a unit held when that one was posted, and the quantity was meant so (rule 408 of docs/stages/07/design.md). */
  corrects?: unknown;
}

export interface CheckedLine<Line extends LineToCheck = LineToCheck> {
  line: Line;
  /** The records of the line's item and batch. */
  item: AppRecord<'erp_item'>;
  batch: AppRecord<'erp_batch'> | null;
  base_units_per_unit: number;
  /** In the item's base unit, and above zero, but for a line that `mayBeZero`. */
  base_quantity: number;
}

type LinesObject = 'erp_stock_movement_line' | 'erp_purchase_receipt_line' | 'erp_delivery_line' | 'erp_material_issue_line' | 'erp_stock_count_line';
/** Rule 10: the lines of the document, in the order of their numbers. All of them count towards the 500, on a receipt or delivery also those of services. `object` is that of the lines, `where` finds them. */
export const linesToPost = async <O extends LinesObject>(ctx: Ctx, object: O, where: Record<string, string>, document: string): Promise<AppRecord<O>[]> => {
  const Line = rowsOf(ctx, object);
  const lines = await Line.find({ where, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 501 });
  if (!lines.length) throw { code: 'NO_LINES', params: { document } };
  if (lines.length > 500) throw { code: 'TOO_MANY_LINES', params: { document, lines: String(await Line.count({ where })) } };
  return lines;
};

export const refuseLine = (line: { line_number: number | null }, item: { code: string }, code: string, params?: Record<string, string>): never => {
  throw { code, params: { line: String(line.line_number), item: item.code, ...params } };
};

/** Rule 15 of one line. `batch` is the record of the line's batch, if it has one. */
export const checkBatch = (line: { line_number: number | null; item: string | null }, item: AppRecord<'erp_item'>, batch?: AppRecord<'erp_batch'> | null): void => {
  if (item.batch_tracked && !batch) refuseLine(line, item, 'BATCH_MISSING');
  if (!item.batch_tracked && batch) refuseLine(line, item, 'BATCH_NOT_USED');
  if (batch && batch.item !== line.item) refuseLine(line, item, 'BATCH_OF_ANOTHER_ITEM', { batch: batch.batch_number });
};

/** Rules 11 (items), 15, 215, 16, 1 and 2 of all lines. Answers what each line is of and its base quantity as its unit is today. */
export const checkLines = async <Line extends LineToCheck>(
  ctx: Ctx, lines: Line[], { date, today, reason, issue, activeItems, mayBeZero, corrects }: DocumentOfLines<Line>,
): Promise<CheckedLine<Line>[]> => {
  const items = await byId(ctx, 'erp_item', lines.map((line) => line.item));
  const batches = await byId(ctx, 'erp_batch', lines.map((line) => line.batch));
  const units = new Map<string, AppRecord<'erp_item_unit'>>();
  const inOtherUnits = lines.filter((line) => line.unit !== items.get(line.item)!.base_unit).map((line) => line.item);
  for (const some of inChunks([...new Set(inOtherUnits)], 100))
    for (const unit of await ctx.api.object('erp_item_unit').find({ where: { item: { $in: some } }, limit: 5000 })) units.set(unit.item + '|' + unit.unit, unit);

  const checked: CheckedLine<Line>[] = [];
  for (const line of lines) {
    const item = items.get(line.item)!;
    const batch = line.batch ? batches.get(line.batch)! : null;
    if (activeItems && item.active === false) refuseLine(line, item, 'ITEM_INACTIVE');
    checkBatch(line, item, batch);
    const expires_on = batch && batch.expires_on && dayText(batch.expires_on);
    if (issue && batch && batch.blocked_since && !LEAVES_UNUSED[reason]) await refuseBlocked(ctx, { line_number: line.line_number, item }, batch);
    if (issue && expires_on && today > expires_on && !LEAVES_UNUSED[reason]) {
      const expired = { batch: batch.batch_number, expires_on };
      if (date > expires_on) refuseLine(line, item, 'BATCH_EXPIRED', expired);
      if (!callerMay(ctx, 'erp_post_correction')) refuseLine(line, item, 'BATCH_EXPIRED_SINCE', expired);
    }
    if (mayBeZero && !whole(line.quantity || 0) && mayBeZero(line)) {
      checked.push({ line, item, batch, base_units_per_unit: 1, base_quantity: 0 });
      continue;
    }
    const base = baseQuantity(line, item, units.get(line.item + '|' + line.unit));
    if (base.refusal) throw base.refusal;
    if (corrects && line.base_units_per_unit != null && whole(line.base_units_per_unit) !== whole(base.base_units_per_unit))
      refuseLine(line, item, 'UNIT_HOLDS_OTHERWISE', { held: String(Number(line.base_units_per_unit)), holds: String(base.base_units_per_unit) });
    checked.push({ line, item, batch, base_units_per_unit: base.base_units_per_unit, base_quantity: base.base_quantity });
  }
  return checked;
};
