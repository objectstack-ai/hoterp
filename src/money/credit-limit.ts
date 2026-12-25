/**
 * The credit of a customer: rule 85 of docs/stages/03/design.md. **Card 7 owns this file** and writes the texts. They are already where they belong, so no action has to be opened for
 * them, but for a refusal: `CREDIT_NOT_ENOUGH`, `CUSTOMER_ON_HOLD` and `EXCHANGE_RATE_MISSING` are declared there. ⛔ Never copy them by hand.
 */

/** For Confirm of a sales order, after `taxAtConfirm`, so that the total with tax is there: `order`, `confirmed` and `onOrder`. */
export const CREDIT_AT_CONFIRM = '';
/** For Post of a delivery that is no return, after the document and its orders are read: `checked`, `orders`, `named`. Nothing leaves for a customer on hold, but for an order that was approved. */
export const HOLD_AT_DELIVERY = '';
/** For Post of a stock movement, after it is read: `ctx.record` is the movement. No issue with the reason sale for a customer on hold. */
export const HOLD_AT_ISSUE = '';
/**
 * For the job of rule 43, which reserves what has become free, for each page of what waits: `lines`, with `customer` and `sales_order`. It leaves those out of `lines` whose customer is on hold and
 * whose order was not approved. Materials of work orders come here too: they have neither, and stay. *Reserve* by hand stays possible.
 */
export const HOLD_AT_SHARING_OUT = '';
