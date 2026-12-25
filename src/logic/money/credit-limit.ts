import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx } from '../context.js';
import type { GoodsLine } from '../goods/documents.js';
import type { AnyOrder, OrderLine, TakenOrder } from '../goods/orders.js';
import type { Confirmed } from '../orders/confirm-order.js';
import type { CheckedLine } from '../stock/lines.js';
import type { OnOrder } from './tax-on-orders.js';

/**
 * The credit of a customer: rule 85 of docs/stages/03/design.md. **Card 7 owns this file** and writes the functions. They are already called where they belong, so no action has to be opened for
 * them, but for a refusal: `CREDIT_NOT_ENOUGH`, `CUSTOMER_ON_HOLD` and `EXCHANGE_RATE_MISSING` are declared there.
 */

/** For Confirm of a sales order, after `taxAtConfirm`, so that the total with tax is there. */
export const creditAtConfirm = async (_ctx: Ctx, _given: { order: AnyOrder; confirmed: Confirmed[]; onOrder: OnOrder }) => {};
/** For Post of a delivery, also of a return, after the document and its orders are read. Nothing leaves for a customer on hold, but for an order that was approved. */
export const holdAtDelivery = async (_ctx: Ctx, _given: { checked: CheckedLine<GoodsLine>[]; orders: Map<string, TakenOrder>; named: Map<string, OrderLine> }) => {};
/** For Post of a stock movement, after it is read. No issue with the reason sale for a customer on hold. */
export const holdAtIssue = async (_ctx: Ctx, _movement: AppRecord<'erp_stock_movement'>) => {};
/**
 * For the job of rule 43, which reserves what has become free, for each page of what waits. It answers those lines without the ones whose customer is on hold and whose order was not approved. Materials
 * of work orders come here too: they have neither, and stay. *Reserve* by hand stays possible.
 */
export const holdAtSharingOut = async <Line extends { customer?: string | null; sales_order?: string }>(_ctx: Ctx, lines: Line[]) => lines;
