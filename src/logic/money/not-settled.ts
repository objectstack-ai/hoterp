import { type Ctx, type Row } from '../context.js';
import { allOf, byId, inChunks } from '../records.js';
import type { Left } from './billing.js';
import { rowsNaming } from './goods-days.js';

/**
 * *Bill* on what was bought names the lines of which something waits for inspection or is held, and makes its draft all the same: whether to pay before that is settled is for the bookkeeper
 * (rule 218 of docs/stages/06-quality/design.md).
 */
export interface NotSettled {
  /** The order or movement. */
  document: string;
  line: number;
  item: string;
  /** The inspections and holds that nobody has finished or decided about yet. */
  open: string;
}

/** Of these goods lines, those on a new draft. Where work done outside is inspected, the source is the report that the receipt has made. */
export const notSettledOf = async (ctx: Ctx, goods: Left[]): Promise<NotSettled[] | undefined> => {
  const billed = new Map<string, Left>(goods.filter(({ why }) => !why).map((one) => [one.line.id, one]));
  /** The goods line by what an inspection or a hold names as the line it came with. */
  const bySource = new Map<string, string>();
  const documents = new Set<string>();
  const add = (document: string, source_line: string, line: string) => {
    documents.add(document);
    bySource.set(source_line, line);
  };
  for (const [id, { line }] of billed) if (line.stock_movement) add(line.stock_movement, id, id);
  const ofOrders = [...billed.values()].filter(({ line }) => line.purchase_order).map(({ line }) => line.id as string);
  for (const line of await rowsNaming(ctx, 'erp_purchase_receipt_line', 'order_line', ofOrders, ['order_line', 'purchase_receipt', 'production_report'])) {
    add(line.purchase_receipt, line.id, line.order_line);
    if (line.production_report) add(line.production_report, line.production_report, line.order_line);
  }
  const open = new Map<string, string[]>();
  const name = (rows: Row[], number: string) => {
    for (const row of rows) {
      const line = bySource.get(row.source_line);
      if (line) open.set(line, [...(open.get(line) ?? []), row[number]]);
    }
  };
  // The inspections first: Finish ends one and makes the hold together, so nothing is missed between the two.
  for (const some of inChunks([...documents], 100)) name(await allOf(ctx, 'erp_inspection', { source_record: { $in: some }, status: { $in: ['open', 'in_progress'] } }, ['source_line', 'inspection_number']), 'inspection_number');
  for (const some of inChunks([...documents], 100)) name(await allOf(ctx, 'erp_hold', { source_record: { $in: some }, status: 'open' }, ['source_line', 'hold_number']), 'hold_number');
  if (!open.size) return undefined;
  const lines = [...billed.values()].filter(({ line }) => open.has(line.id));
  const items = await byId(ctx, 'erp_item', lines.map(({ line }) => line.item), ['code']);
  return lines.map(({ line, document }) => ({ document, line: line.line_number, item: items.get(line.item)!.code!, open: [...new Set(open.get(line.id)!)].join(', ') }));
};
