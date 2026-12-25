/**
 * What only bills to customers need as they are saved: rules 51 to 53 and 60 of docs/stages/03/design.md. **Card 3 owns this file.** The hooks have the text already in its place
 * (src/hooks/sales-bill.hook.ts). What the actions ask is in src/logic/money/sales-bills.ts. ⛔ Never copy one by hand.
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
