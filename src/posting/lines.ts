import type { RefusalCode } from './refusals.js';

/**
 * What the lines of every document that moves stock are checked for before anything is written: rules 1, 2, 10, 11, 15 and 16 of
 * docs/stages/01/design.md, and rule 215 of docs/stages/06-quality/design.md. The source text goes between the posting routine, whose functions it uses, and the action's own source.
 * ⛔ Never copy it by hand.
 *
 * ```ts
 * body: postingBody(LINE_CHECKS + `
 *   …
 *   const lines = await linesToPost(Line, { stock_movement: id }, document);       // rule 10
 *   const checked = await checkLines(lines, { date, today, reason, issue: true }); // rules 1, 2, 11, 15, 16, 215
 * `),
 * refusals: refusals(…, ...LINE_REFUSALS, ...POSTING_REFUSALS),
 * ```
 *
 * They refuse the first thing that is wrong, in the order of the lines. Read what they are given after the document's status has changed
 * (step 2 of the order of writes).
 */
export interface LineChecks {
  /** Rule 10: the lines of the document, in the order of their numbers. All of them count towards the 500, on a receipt or delivery also those of services. `Line` is `ctx.api.object(…)` of the lines, `where` finds them. */
  linesToPost(Line: unknown, where: Record<string, string>, document: string): Promise<LineToCheck[]>;
  /** Rule 15 of one line. `batch` is the record of the line's batch, if it has one. */
  checkBatch(line: LineToCheck, item: Record<string, unknown>, batch?: Record<string, unknown> | null): void;
  /** Rules 11 (items), 15, 215, 16, 1 and 2 of all lines. Answers what each line is of and its base quantity as its unit is today. */
  checkLines(lines: LineToCheck[], document: DocumentOfLines): Promise<CheckedLine[]>;
}

export interface LineToCheck {
  id: string;
  line_number: number;
  item: string;
  batch?: string | null;
  quantity: number;
  unit?: string | null;
}

export interface DocumentOfLines {
  date: string;
  today: string;
  /** One of the ledger's reasons. Rules 16 and 215 let *scrap* and *returned to supplier* pass. */
  reason: string;
  /** Whether goods leave the company: rules 16 and 215 are about an issue and not about a transfer. */
  issue?: boolean;
  /** Whether an inactive item is refused, as rule 11 has it for a receipt. */
  activeItems?: boolean;
  /** Which lines may have no quantity: one of outside work that has only scrapped pieces (rule 276 of docs/stages/05/design.md). */
  mayBeZero?: (line: LineToCheck) => boolean;
}

export interface CheckedLine {
  line: LineToCheck;
  /** The records of the line's item and batch. */
  item: Record<string, unknown>;
  batch: Record<string, unknown> | null;
  base_units_per_unit: number;
  /** In the item's base unit, and above zero, but for a line that `mayBeZero`. */
  base_quantity: number;
}

/** What these checks may refuse with: an action that posts what its lines say declares them. */
export const LINE_REFUSALS = [
  'NO_LINES',
  'TOO_MANY_LINES',
  'ITEM_INACTIVE',
  'BATCH_MISSING',
  'BATCH_NOT_USED',
  'BATCH_OF_ANOTHER_ITEM',
  'BATCH_EXPIRED',
  'BATCH_EXPIRED_SINCE',
  'QUANTITY_NOT_ABOVE_ZERO',
  'UNIT_NOT_OF_ITEM',
  'TOO_MANY_DECIMALS',
  'NOT_WHOLE',
  'ROUNDS_TO_ZERO',
] satisfies RefusalCode[];

export const LINE_CHECKS = `
const linesToPost = async (Line, where, document) => {
  const lines = await Line.find({ where, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 501 });
  if (!lines.length) throw { code: 'NO_LINES', params: { document } };
  if (lines.length > 500) throw { code: 'TOO_MANY_LINES', params: { document, lines: String(await Line.count({ where })) } };
  return lines;
};
const refuseLine = (line, item, code, params) => {
  throw { code, params: { line: String(line.line_number), item: item.code, ...params } };
};
const checkBatch = (line, item, batch) => {
  if (item.batch_tracked && !batch) refuseLine(line, item, 'BATCH_MISSING');
  if (!item.batch_tracked && batch) refuseLine(line, item, 'BATCH_NOT_USED');
  if (batch && batch.item !== line.item) refuseLine(line, item, 'BATCH_OF_ANOTHER_ITEM', { batch: batch.batch_number });
};
const checkLines = async (lines, { date, today, reason, issue, activeItems, mayBeZero }) => {
  const items = await byId('erp_item', lines.map((line) => line.item));
  const batches = await byId('erp_batch', lines.map((line) => line.batch));
  const units = new Map();
  const inOtherUnits = lines.filter((line) => line.unit !== items.get(line.item).base_unit).map((line) => line.item);
  for (const some of inChunks([...new Set(inOtherUnits)], 100))
    for (const unit of await ctx.api.object('erp_item_unit').find({ where: { item: { $in: some } }, limit: 5000 })) units.set(unit.item + '|' + unit.unit, unit);

  const checked = [];
  for (const line of lines) {
    const item = items.get(line.item);
    const batch = line.batch ? batches.get(line.batch) : null;
    if (activeItems && item.active === false) refuseLine(line, item, 'ITEM_INACTIVE');
    checkBatch(line, item, batch);
    const expires_on = batch && batch.expires_on && String(batch.expires_on).slice(0, 10);
    if (issue && batch && batch.blocked_since && !LEAVES_UNUSED[reason]) await refuseBlocked({ line_number: line.line_number, item }, batch);
    if (issue && expires_on && today > expires_on && !LEAVES_UNUSED[reason]) {
      const expired = { batch: batch.batch_number, expires_on };
      if (date > expires_on) refuseLine(line, item, 'BATCH_EXPIRED', expired);
      if (!callerMay('erp_post_correction')) refuseLine(line, item, 'BATCH_EXPIRED_SINCE', expired);
    }
    if (mayBeZero && !whole(line.quantity || 0) && mayBeZero(line)) {
      checked.push({ line, item, batch, base_units_per_unit: 1, base_quantity: 0 });
      continue;
    }
    const { refusal, ...base } = baseQuantity(line, item, units.get(line.item + '|' + line.unit));
    if (refusal) throw refusal;
    checked.push({ line, item, batch, ...base });
  }
  return checked;
};
`;
