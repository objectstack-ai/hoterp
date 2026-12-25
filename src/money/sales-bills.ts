/**
 * What only bills to customers need as they are saved: rules 51 to 53 and 60 of docs/stages/03/design.md. **Card 3 owns this file.** The hooks have the text already in its place
 * (src/hooks/sales-bill.hook.ts). ⛔ Never copy it by hand.
 */

/**
 * For the hook of a line, between `billLineAsSaved` and `billLineAmounts`: `line`, `before`, `byPerson`, and `bill`, null where there is nothing to do. Item, unit, base quantity, description, price, discount and tax rate
 * come from the order line that is named, and price and tax rate of a *plain line* are looked up as on an order. What it writes goes to `line` and to `ctx.input`.
 */
export const GOODS_ON_SALES_LINE = '';
