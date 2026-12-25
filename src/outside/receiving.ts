import type { RefusalCode } from '../posting/refusals.js';

/**
 * Rules 276 and 277 of docs/stages/05/design.md: a receipt of outside work is its report. **Card 9 of stage 5 owns this file.** Its texts do nothing yet, and each is
 * called already from where it belongs. What a text refuses with goes on the list beside it, which its caller declares.
 */

/** Of the hook of a receipt's line. */
export const RECEIVED_LINE_REFUSALS = ['NOT_BUILT_YET'] satisfies RefusalCode[];
/**
 * Behind `itemOfOrderLine`, with `named`, the order line: scrap, its reason, batch number and *report anyway* are only for outside work. Until that is written nobody
 * enters them.
 */
export const outsideOnReceiptLine = `
      if (byPerson && ctx.event !== 'beforeDelete' && (Number(line.scrapped_quantity || 0) || line.scrap_reason || line.batch_number || line.report_anyway)) throw { code: 'NOT_BUILT_YET' };
`;

/** For Receive: `comesAsPieces(line)`, whether an order line is for outside work. It then goes to its own warehouse, and not with the goods as other services do. */
export const COMES_AS_PIECES = `
const comesAsPieces = (line) => false;
`;

/**
 * For Post and Reverse of a receipt, on its lines and the order lines they name:
 *
 * - `mayBeZero(line, order_line)`: whether a line without a quantity is one all the same, because its pieces were scrapped or it brings what is owed.
 * - `onlyTakesOwed(line, order_line)`: whether the line brings no pieces and only takes what is owed, so that its purchase order may be closed. A line that names no order line
 *   is asked too, with `order_line` undefined.
 * - `countsAsDelivered(line, order_line, quantity)`: what the line adds to *delivered*, a whole number: with *scrapped pieces are paid* those too.
 * - `ordersOfReports(named)`: the work orders of the order lines for outside work, and the orders that those are made for (rule 126 of stage 4), as `takeOrders` wants
 *   them. They are held together with the orders that the goods of the receipt are for, because work orders are taken by id.
 */
export const RECEIVED_PIECES = `
const mayBeZero = (line, order_line) => false;
const onlyTakesOwed = (line, order_line) => false;
const countsAsDelivered = (line, order_line, quantity) => quantity;
// A receipt of outside work is its report: until card 9 writes that, none is posted.
const ordersOfReports = async (named) => { if ([...named.values()].some((line) => line.work_order_operation)) throw { code: 'NOT_BUILT_YET' }; return []; };
`;

/** Of Return on a receipt, and of Post of the return. */
export const RETURNED_PIECES_REFUSALS = [] satisfies RefusalCode[];
/** Rule 277: `refusePiecesReturned(line, order_line, item)`: a line for outside work is not sent back. Asked before what stage 2 says of a service. */
export const RETURNED_PIECES = `
const refusePiecesReturned = (line, order_line, item) => {};
`;

/** Of Post of a receipt, and of its reversal. */
export const RECEIVED_REFUSALS = ['NOT_BUILT_YET'] satisfies RefusalCode[];
/**
 * For Post of a receipt, once its orders are taken. `now` has `document`, `checked` lines, `named` order lines, their `orders`, the date and `today`.
 *
 * - `outsideReports(now, hold)`: works out the reports that this receipt makes. Answers `rows` and `locks` for the posting routine, behind
 *   the goods of the receipt. The lines of one work order go by operation number, and each counts what those before it bring and take.
 * - `writeReports(reports, balances, taken)`: in `check` of the posting routine, after the order lines: the reports, the numbers of the work orders, *on order*.
 * - `stampReports(reports, posted_at)`: gives them the time of the receipt.
 * - `withReports(reports, answer)`: what Post answers. `answer` is that of the goods, with their `outcome`. A sentence of its own goes on `RECEIVED_OUTCOMES`, and its
 *   Chinese into src/translations/zh-Hans/outside/receiving.ts.
 *
 * The report brings its product into the warehouse of the receipt, and not into that of its order as Post of a report does (rules 117 and 276).
 * The checks of rules 114 to 118 are in src/actions/production-reports.action.ts, inside its texts. Once that file names functions (#338), a receipt calls the same.
 */
export const RECEIVED = `
const outsideReports = async (now, hold) => ({ rows: [], locks: [] });
const writeReports = async (reports, balances, taken) => {};
const stampReports = async (reports, posted_at) => {};
const withReports = (reports, answer) => answer;
`;
/** What Post of a receipt says besides, by outcome. */
export const RECEIVED_OUTCOMES: Record<string, string> = {};
/** For Reverse of a receipt: the same, with `original`, its `lines`, `named` and `orders`. The reports go first, the last one posted first. */
export const RECEIVED_BACK = `
const outsideReportsBack = async (now) => ({ rows: [], locks: [] });
const writeReportsBack = async (reports, balances, taken) => {};
const stampReportsBack = async (reports, posted_at) => {};
`;

/** Of the hook of a production report. */
export const REPORTED_BY_HAND_REFUSALS = [] satisfies RefusalCode[];
/** Rule 277, of a report that a person saves, with its `operation` and `order`: one of an outside operation is made by a receipt only. */
export const outsideOnReport = '';

/** Of the buttons of an operation and of a report. */
export const ONLY_RECEIVED_REFUSALS = [] satisfies RefusalCode[];
/** Rule 277: `refuseOutside(operation, order)` for Start, Report and Post of a report, and `refuseReportOfReceipt(report)` for its Reverse alone. */
export const ONLY_RECEIVED = `
const refuseOutside = async (operation, order) => {};
const refuseReportOfReceipt = async (report) => {};
`;
