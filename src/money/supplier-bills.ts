/**
 * What only suppliers' bills and credits need as they are saved: rules 69 and 72 of docs/stages/03/design.md. **Card 6 owns this file.** The hooks have the texts already in their place
 * (src/hooks/purchase-bill.hook.ts). What the actions ask is in src/logic/money/supplier-bills.ts. ⛔ Never copy them by hand.
 */

/** For the hook of the bill, last: `next`, `before`. That a number is not there twice is checked by Post, which holds the supplier for it. */
export const SUPPLIER_BILL_SAVED = '';
/** For the hook of a line, between `billLineAsSaved` and `billLineAmounts`, as `GOODS_ON_SALES_LINE` in sales-bills.ts, and what a line that names a `credited_line` takes from it. */
export const GOODS_ON_PURCHASE_LINE = '';
/** For the hook of a line, last, as `TAX_OF_SALES_CREDIT` in sales-credits.ts. */
export const TAX_OF_PURCHASE_CREDIT = '';

/** For the hook of a purchase order's line, as `SALES_BILL_NAMES_LINE` in sales-bills.ts. */
export const PURCHASE_BILL_NAMES_LINE = '';
