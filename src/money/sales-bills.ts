/**
 * What only bills to customers need as they are saved: rules 51 to 53 and 60 of docs/stages/03/design.md. **Card 3 owns this file.** The hooks have the text already in its place
 * (src/hooks/sales-bill.hook.ts), and so have the actions of stages 1 and 2 that ask what is billed. ⛔ Never copy one by hand.
 */

/**
 * For the hook of a line, between `billLineAsSaved` and `billLineAmounts`: `line`, `before`, `byPerson`, and `bill`, null where there is nothing to do. Item, unit, base quantity, description, price, discount and tax rate
 * come from the order line that is named, and price and tax rate of a *plain line* are looked up as on an order. What it writes goes to `line` and to `ctx.input`.
 */
export const GOODS_ON_SALES_LINE = '';

/**
 * For the hook of a sales order's line, as it is deleted by a person or an action: rule 31 as stage 3 has it. `before` is the line and `paramsOfLine` answers the parameters of `LINE_IS_NAMED` but
 * `other`, the number of a bill or credit that names the line, whatever its state.
 */
export const SALES_BILL_NAMES_LINE = '';
/**
 * For Reverse of a delivery or a return of one, when its orders are held and before anything is written: rule 40 as stage 3 has it. `lines`, `named` (the order lines, by id, as they are now), `moved`
 * (`{ order_line, change }`, as they will be), `items`, `date`, `today`, `document` and `isReturn`. Refuses with `GOODS_ARE_BILLED`.
 */
export const BILLED_AT_REVERSAL = '';
/**
 * For Reverse of a stock movement, when it is held and before anything is written: one with a billed line is not reversed before the bill is, on either side. `id`, `original` and `document`.
 * Refuses with `GOODS_ARE_BILLED`.
 */
export const BILLED_ON_MOVEMENT = '';
