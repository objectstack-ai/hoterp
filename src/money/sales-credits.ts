/**
 * What only credits to customers need as they are saved: rules 57 and 58 of docs/stages/03/design.md. **Card 4 owns this file.** The hooks have the texts already in their place
 * (src/hooks/sales-bill.hook.ts), and so have the actions of stage 2 that count returns by days. ⛔ Never copy them by hand.
 */

/** For the hook of a line, after `GOODS_ON_SALES_LINE` and with the same: what a line that names a `credited_line` takes from it. */
export const CREDITED_ON_SALES_LINE = '';
/** For the hook of a line, last. The tax of a line that names a `credited_line` comes from that line and not from the sum of its rate, so the tax rows and totals of a credit are written anew here. */
export const TAX_OF_SALES_CREDIT = '';

/**
 * Rules 38 and 40 of stage 2, counted by days as stage 3 has it: a return brings back at most what its line has left on the return's date and on every later day, with the returns and reversals dated through
 * that day. These three are for receipts and deliveries alike: `DOC` says which. This one stands in front, in Post, Reverse and Return. What Return offers needs no change: its draft is dated today, and
 * nothing is dated later.
 */
export const GOODS_BY_DAY = '';
/** For Post of a return, after what has come back altogether is checked: `moved`, `sent` (the lines that are returned, by id), `originals` and `date`. Refuses with `MORE_THAN_MOVED`, reason `then`. */
export const RETURN_BY_DAY = '';
/**
 * For Reverse of a receipt or a delivery, after `HAS_RETURN`: not as of a day before the date on which one of its returns was reversed. `lines`, `date` and `document`. Refuses with
 * `REVERSED_TOO_EARLY`, reason `return`, which names the first day that is possible.
 */
export const RETURNED_AFTER_REVERSAL = '';
