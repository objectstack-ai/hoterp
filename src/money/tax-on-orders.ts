import type { PURCHASE_ORDER, SALES_ORDER } from '../posting/drafts.js';

/**
 * Tax on orders: rule 53 of docs/stages/03/design.md. **Card 2 owns this file** and writes the texts. They are already where they belong, so no hook or action has to be opened for them, but for a
 * new refusal. ⛔ Never copy them by hand.
 */
type Order = typeof SALES_ORDER | typeof PURCHASE_ORDER;

/** What the texts below have in common. It stands beside `PRICING`, in front of them all: in the hooks of the lines, in Confirm, in Copy, and in `DRAFT_ORDERS`. */
export const TAX_ON_ORDERS = '';
/** What Copy takes over of the order itself, beside what stage 2 takes. A field is on the new order before `taxOnCopy` runs. */
export const COPIED_WITH_ORDER = { erp_sales_order: [], erp_purchase_order: [] } as const satisfies Record<Order['object'], readonly string[]>;

/**
 * For the hook of an order's line, last. It finds what `priceOnLine` finds: `line`, `before`, `item`, `byPerson`, and the order is held. A new line takes the rate of the customer or
 * supplier, else that of the item, and so does a line whose item changes without a rate entered with it. A rate that a person empties stays empty. Then *Tax* and *Total with Tax* of the order.
 */
export const taxOnOrderLine = (_order: Order) => '';
/** For the hook of an order, last: when a draft gets another customer or supplier, every line takes a rate anew. */
export const taxOnOrder = (_order: Order) => '';
/**
 * For Confirm, after the order is read and checked and before anything is reserved. `order` and `confirmed` (`{ line, next }` for each line) are there. It gives a line that was last confirmed before orders
 * had tax its rate (*Upgrading*), refuses nothing, and works out tax and total anew. What it puts into `onOrder` is written to the order.
 */
export const taxAtConfirm = (_order: Order) => '';
/**
 * For Copy, before the new lines are saved: `original`, its `lines`, `items`, the new order `made`, and `copies`, one for each of `lines`, with price and amount. A tax rate goes on `copies`. `total` is
 * there too, and what it puts into `onOrder` is written with it.
 */
export const taxOnCopy = (_order: Order) => '';
/**
 * For the purchase orders that are made from requests and reorder levels (`DRAFT_ORDERS`), before the lines are saved: the new `order`, `suppliers`, and `priced`, its lines with price and amount. The same
 * holds for `total` and `onOrder`.
 */
export const TAX_ON_MADE_ORDERS = '';
