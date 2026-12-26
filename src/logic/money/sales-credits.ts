import type { Ctx, LineHook, Row } from '../context.js';
import type { documentOf, GoodsLine } from '../goods/documents.js';
import type { CheckedLine } from '../stock/lines.js';
import type { LineOnBill } from './bills-as-saved.js';

/** What only credits to customers need: rules 57 and 58 of docs/stages/03/design.md. **Card 4 owns this file** and writes the functions. They are already called where they belong. */

/** For the hook of a bill's line, after `goodsOnSalesLine`: what a line that names a `credited_line` takes from it. */
export const creditedOnSalesLine = async (_ctx: LineHook, _taken: LineOnBill) => {};
/** For the hook of a line, last. The tax of a line that names a `credited_line` comes from that line and not from the sum of its rate, so the tax rows and totals of a credit are written anew here. */
export const taxOfSalesCredit = async (_ctx: LineHook, _taken: LineOnBill) => {};

/**
 * Rules 38 and 40 of stage 2, counted by days as rule 58 has it. A return brings back at most what its line has left on the return's date and on every
 * later day, with the returns and reversals dated through that day. These are for receipts and deliveries alike: `DOC` says which. What Return offers needs no change: its draft is dated today, and
 * nothing is dated later.
 */
type Doc = ReturnType<typeof documentOf>['DOC'];

/** For Post of a return, after what has come back altogether is checked. `sent` are the lines that are returned, by id. Refuses with `MORE_THAN_MOVED`, reason `then`. */
export const returnByDay = async (_ctx: Ctx, _DOC: Doc, _given: { moved: CheckedLine<GoodsLine>[]; sent: Map<string, Row>; originals: Map<string, Row>; date: string }) => {};
/**
 * For Reverse of a receipt or a delivery, after `HAS_RETURN`: not as of a day before the date on which one of its returns was reversed. Refuses with `REVERSED_TOO_EARLY`, reason `return`, which names the
 * first day that is possible.
 */
export const returnedAfterReversal = async (_ctx: Ctx, _DOC: Doc, _given: { lines: GoodsLine[]; date: string; document: string }) => {};
