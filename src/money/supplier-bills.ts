/**
 * What only suppliers' bills and credits need as they are saved: rules 69 and 72 of docs/stages/03/design.md. **Card 6 owns this file.** The hooks have the texts already in their place
 * (src/hooks/purchase-bill.hook.ts), and so have the actions of a purchase order that ask what is billed. ⛔ Never copy them by hand.
 */

/** For the hook of the bill, last: `next`, `before`. That a number is not there twice is checked by Post, which holds the supplier for it. */
export const SUPPLIER_BILL_SAVED = '';
/** For the hook of a line, between `billLineAsSaved` and `billLineAmounts`, as `GOODS_ON_SALES_LINE` in sales-bills.ts, and what a line that names a `credited_line` takes from it. */
export const GOODS_ON_PURCHASE_LINE = '';
/** For the hook of a line, last, as `TAX_OF_SALES_CREDIT` in sales-credits.ts. */
export const TAX_OF_PURCHASE_CREDIT = '';

/** For the hook of a purchase order's line, as `SALES_BILL_NAMES_LINE` in sales-bills.ts. */
export const PURCHASE_BILL_NAMES_LINE = '';
/**
 * For Confirm of a purchase order, for each line after `LESS_THAN_DELIVERED`: not below what is billed. `line`, `ordered_quantity`, `item` and `params`. Refuses with `LESS_THAN_DELIVERED`, reason
 * `billed`.
 */
export const BILLED_AT_CONFIRM = '';
/** For Cancel of a purchase order, after `ORDER_HAS_MOVED`: not while a line has something billed. `id` and `document`. Refuses with `ORDER_HAS_MOVED`, reason `billed`. */
export const BILLED_AT_CANCEL = '';
