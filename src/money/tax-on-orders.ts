import type { PURCHASE_ORDER, SALES_ORDER } from '../posting/drafts.js';

/**
 * Tax on orders: rule 53 of docs/stages/03/design.md. **Card 2 owns this file** and writes the texts for the hooks; those for the actions are in src/logic/money/tax-on-orders.ts. They are already where they belong, so no hook has to be opened for them, but for a
 * new refusal. ⛔ Never copy them by hand.
 */
type Order = typeof SALES_ORDER | typeof PURCHASE_ORDER;

/** What the texts below have in common. It stands beside `PRICING`, in front of them all: in the hooks of the lines, in Confirm, in Copy, and in `DRAFT_ORDERS`. */
export const TAX_ON_ORDERS = '';

/**
 * For the hook of an order's line, last. It finds what `priceOnLine` finds: `line`, `before`, `item`, `byPerson`, and the order is held. A new line takes the rate of the customer or
 * supplier, else that of the item, and so does a line whose item changes without a rate entered with it. A rate that a person empties stays empty. Then *Tax* and *Total with Tax* of the order.
 */
export const taxOnOrderLine = (_order: Order) => '';
/** For the hook of an order, last: when a draft gets another customer or supplier, every line takes a rate anew. */
export const taxOnOrder = (_order: Order) => '';
