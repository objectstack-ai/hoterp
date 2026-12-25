import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx, Row } from '../context.js';
import type { AnyOrder } from '../goods/orders.js';
import type { Confirmed } from '../orders/confirm-order.js';
import type { OrderSide } from '../orders/order-buttons.js';

/**
 * Tax on orders: rule 53 of docs/stages/03/design.md. **Card 2 owns this file** and writes the functions. They are already called where they belong, so no action has to be opened for them, but for a
 * new refusal. What the hooks of the orders and their lines need is in src/money/tax-on-orders.ts, until these are functions too.
 */

/** What these functions have written to the order, with its total. */
export type OnOrder = Record<string, unknown>;
/** A line as it is saved, with price and amount. A tax rate goes on it. */
type Priced = Record<string, any>;

/** What Copy takes over of the order itself, beside what stage 2 takes. A field is on the new order before `taxOnCopy` runs. */
export const COPIED_WITH_ORDER = { erp_sales_order: [], erp_purchase_order: [] } as const satisfies Record<OrderSide['object'], readonly string[]>;

/**
 * For Confirm, after the order is read and checked and before anything is reserved. It gives a line that was last confirmed before orders had tax its rate (*Upgrading*), refuses nothing, and works
 * out tax and total anew.
 */
export const taxAtConfirm = async (_ctx: Ctx, _side: OrderSide, _given: { order: AnyOrder; confirmed: Confirmed[]; onOrder: OnOrder }) => {};
/** For Copy, before the new lines are saved: `copies` has one for each of `lines`. */
export const taxOnCopy = async (_ctx: Ctx, _side: OrderSide, _given: {
  original: Row; lines: Row[]; items: Map<string, AppRecord<'erp_item'>>; made: Row; copies: Priced[]; total: number; onOrder: OnOrder;
}) => {};
/** For the purchase orders that are made from requests and reorder levels, before the lines are saved. */
export const taxOnMadeOrder = async (_ctx: Ctx, _given: {
  order: AppRecord<'erp_purchase_order'>; suppliers: Map<string, AppRecord<'erp_supplier'>>; priced: Priced[]; total: number; onOrder: OnOrder;
}) => {};
