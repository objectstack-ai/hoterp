import type { RefusalCode } from '../posting/refusals.js';

/**
 * Rules 276 and 277 of docs/stages/05/design.md: a receipt of outside work is its report. **Card 9 of stage 5 owns this file.** Its texts do nothing yet, and each is
 * called already from where it belongs. What a text refuses with goes on the list beside it, which its caller declares.
 */

/** Of the hook of a receipt's line. */
export const RECEIVED_LINE_REFUSALS = [] satisfies RefusalCode[];
/** Behind `itemOfOrderLine`, with `named`, the order line: scrap, its reason, batch number and *report anyway* are only for outside work. */
export const outsideOnReceiptLine = '';

/** For Receive: `comesAsPieces(line)`, whether an order line is for outside work. It then goes to its own warehouse, and not with the goods as other services do. */
export const COMES_AS_PIECES = `
const comesAsPieces = (line) => false;
`;

/**
 * For Post and Reverse of a receipt, on its lines and the order lines they name:
 *
 * - `mayBeZero(line, order_line)`: whether a line without a quantity is one all the same, because its pieces were scrapped or it brings what is owed.
 * - `onlyTakesOwed(line, order_line)`: whether the line brings no pieces and only takes what is owed, so that its purchase order may be closed.
 * - `countsAsDelivered(line, order_line, quantity)`: what the line adds to *delivered*, a whole number: with *scrapped pieces are paid* those too.
 */
export const RECEIVED_PIECES = `
const mayBeZero = (line, order_line) => false;
const onlyTakesOwed = (line, order_line) => false;
const countsAsDelivered = (line, order_line, quantity) => quantity;
`;

/** Of Post of a receipt, and of its reversal. */
export const RECEIVED_REFUSALS = [] satisfies RefusalCode[];
/**
 * For Post of a receipt, once its orders are taken. `now` has `document`, `checked` lines, `named` order lines, their `orders`, the date and `today`.
 *
 * - `outsideReports(now, hold)`: holds the work orders and works out the reports that this receipt makes. Answers `rows` and `locks` for the posting routine, behind
 *   the goods of the receipt. The lines of one work order go by operation number, and each counts what those before it bring and take.
 * - `writeReports(reports, balances, taken)`: in `check` of the posting routine, after the order lines: the reports, the numbers of the work orders, *on order*.
 * - `stampReports(reports, posted_at)`: gives them the time of the receipt.
 */
export const RECEIVED = `
const outsideReports = async (now, hold) => ({ rows: [], locks: [] });
const writeReports = async (reports, balances, taken) => {};
const stampReports = async (reports, posted_at) => {};
`;
/** For Reverse of a receipt: the same, with `original`, its `lines`, `named` and `orders`. The reports go first, the last one posted first. */
export const RECEIVED_BACK = `
const outsideReportsBack = async (now) => ({ rows: [], locks: [] });
const writeReportsBack = async (reports, balances, taken) => {};
const stampReportsBack = async (reports, posted_at) => {};
`;

/** Of the buttons of an operation and of a report. */
export const ONLY_RECEIVED_REFUSALS = [] satisfies RefusalCode[];
/** Rule 277: `refuseOutside(operation, order)` for Start, Report and Post of a report, and `refuseReportOfReceipt(report)` for its Reverse alone. */
export const ONLY_RECEIVED = `
const refuseOutside = async (operation, order) => {};
const refuseReportOfReceipt = async (report) => {};
`;
