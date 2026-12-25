import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx, LineHook, Row } from '../context.js';
import type { LineOfDraft } from '../drafts.js';
import type { GoodsLine } from '../goods/documents.js';
import type { OrderLine, OrderObject, TakenOrder } from '../goods/orders.js';
import type { Operation, WorkOrder } from '../production/work-orders.js';
import type { CheckedLine } from '../stock/lines.js';
import type { Lock, PostedBalance, PostingRow, Taken } from '../stock/posting.js';

/**
 * Rules 276 and 277 of docs/stages/05/design.md: a receipt of outside work is its report. **Card 9 of stage 5 owns this file.** Its functions do nothing yet, and each is
 * called already from where it belongs. What a function refuses with goes on the list for it in src/outside/receiving.ts, which its callers declare.
 */

/**
 * For the hook of a receipt's line, with `named`, the order line: scrap, its reason, batch number and *report anyway* are only for outside work. Until that is written nobody
 * enters them.
 */
export const outsideOnReceiptLine = async (ctx: LineHook, { line, byPerson }: LineOfDraft, _named: Row | null | undefined) => {
  if (byPerson && ctx.event !== 'beforeDelete' && (Number(line.scrapped_quantity || 0) || line.scrap_reason || line.batch_number || line.report_anyway)) throw { code: 'NOT_BUILT_YET' };
};

/** For Receive: whether an order line is for outside work. It then goes to its own warehouse, and not with the goods as other services do. */
export const comesAsPieces = (_line: OrderLine): boolean => false;

// For Post and Reverse of a receipt, on its lines and the order lines they name.

/** Whether a line without a quantity is one all the same, because its pieces were scrapped or it brings what is owed. */
export const mayBeZero = (_line: GoodsLine, _order_line: OrderLine): boolean => false;
/** Whether the line brings no pieces and only takes what is owed, so that its purchase order may be closed. A line that names no order line is asked too. */
export const onlyTakesOwed = (_line: GoodsLine, _order_line: OrderLine | undefined): boolean => false;
/** What the line adds to *delivered*, a whole number: with *scrapped pieces are paid* those too. */
export const countsAsDelivered = (_line: GoodsLine, _order_line: OrderLine, quantity: number): number => quantity;
/**
 * The work orders of the order lines for outside work, and the orders that those are made for (rule 126 of stage 4), as `takeOrders` wants
 * them. They are held together with the orders that the goods of the receipt are for, because work orders are taken by id.
 */
export const ordersOfReports = async (_ctx: Ctx, named: Map<string, OrderLine>): Promise<{ object: OrderObject; ids: string[] }[]> => {
  // A receipt of outside work is its report: until that is written, none is posted.
  if ([...named.values()].some((line) => line.work_order_operation)) throw { code: 'NOT_BUILT_YET' };
  return [];
};

/** Rule 277, for Return on a receipt and for Post of the return: a line for outside work is not sent back. Asked before what stage 2 says of a service. */
export const refusePiecesReturned = (_line: GoodsLine, _order_line: OrderLine | undefined, _item: Pick<AppRecord<'erp_item'>, 'code' | 'kind'>): void => {};

/** A receipt once its orders are taken. */
interface Receipt {
  document: Row;
  date: string;
  today: string;
  checked: CheckedLine<GoodsLine>[];
  /** The order lines, by id, and their orders. */
  named: Map<string, OrderLine>;
  orders: Map<string, TakenOrder>;
}
/** The reports that a receipt makes, or takes back: what they move in stock, for the posting routine. */
export interface Reports {
  rows: PostingRow[];
  locks: Lock[];
}

/**
 * Works out the reports that this receipt makes. Its `rows` and `locks` go behind the goods of the receipt. The lines of one work order go by operation number,
 * and each counts what those before it bring and take. `hold` is false for the first look before the transaction.
 *
 * The report brings its product into the warehouse of the receipt, and not into that of its order as Post of a report does (rules 117 and 276).
 * The checks of rules 114 to 118 are in src/logic/production/post-report.ts, and a receipt calls the same.
 */
export const outsideReports = async (_ctx: Ctx, _now: Receipt, _hold: boolean): Promise<Reports> => ({ rows: [], locks: [] });
/** In `check` of the posting routine, after the order lines: the reports, the numbers of the work orders, *on order*. */
export const writeReports = async (_ctx: Ctx, _reports: Reports, _balances: PostedBalance[], _taken: Taken[]): Promise<void> => {};
/** Gives them the time of the receipt. */
export const stampReports = async (_ctx: Ctx, _reports: Reports, _posted_at: string): Promise<void> => {};
/** What Post answers. `answer` is that of the goods, with their `outcome`. A sentence of its own goes on `RECEIVED_OUTCOMES`, and its Chinese into src/translations/zh-Hans/outside/receiving.ts. */
export const withReports = <Answer extends object>(_reports: Reports, answer: Answer): Answer => answer;

/** For Reverse of a receipt: the same, with the `original` and its `lines`. The reports go first, the last one posted first. */
export const outsideReportsBack = async (_ctx: Ctx, _now: Omit<Receipt, 'document' | 'checked'> & { original: Row; lines: GoodsLine[] }): Promise<Reports> => ({ rows: [], locks: [] });
export const writeReportsBack = async (_ctx: Ctx, _reports: Reports, _balances: PostedBalance[], _taken: Taken[]): Promise<void> => {};
export const stampReportsBack = async (_ctx: Ctx, _reports: Reports, _posted_at: string): Promise<void> => {};

/** Rule 277, for the hook of a production report that a person saves: one of an outside operation is made by a receipt only. */
export const outsideOnReport = async (_ctx: LineHook, _operation: AppRecord<'erp_work_order_operation'> | null, _order: AppRecord<'erp_work_order'>): Promise<void> => {};
/** Rule 277, for Start, Report and Post of a report. */
export const refuseOutside = async (_ctx: Ctx, _operation: Operation, _order: WorkOrder): Promise<void> => {};
/** The same for Reverse of a report alone. */
export const refuseReportOfReceipt = async (_ctx: Ctx, _report: AppRecord<'erp_production_report'>): Promise<void> => {};
