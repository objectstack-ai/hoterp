import type { ActionContext } from '@objectstack/spec/ui';
import { takeAtEnd } from '../blanket/taken.js';
import { rowsOf } from '../context.js';
import { PURCHASE_ORDER, SALES_ORDER } from '../drafts.js';
import { openOn, writeHowFarBilled, type OrderLine } from '../goods/orders.js';
import { billedAtCancel } from '../money/supplier-bills.js';
import { toBillOn } from '../money/to-bill.js';
import { refuseReceived } from '../outside/ordering.js';
import { fromWhole, inDecimals, whole } from '../quantities.js';
import { byId } from '../records.js';
import { countingRequests, endLines, pressedOn, refuseState, takeOwn, type OrderButton, type OrderSide } from './order-buttons.js';

/** *Close*, *Cancel Order* and *Reopen*: rules 30 and 32 of docs/stages/02/design.md. */
type SalesButton = ActionContext<'erp_sales_order', unknown>;
type PurchaseButton = ActionContext<'erp_purchase_order', unknown>;
const SALES = 'erp_keep_sales_orders';
const PURCHASING = 'erp_keep_purchase_orders';

/** Rule 32: nothing on the order is open or reserved any more. Changes that were not confirmed stay on its lines and count at the next Confirm. */
const close = async (ctx: OrderButton, side: OrderSide, capability: string) => {
  const id = pressedOn(ctx, capability);
  return ctx.api.transaction(async () => {
    const order = await takeOwn(ctx, side.object, id, [['confirmed', 'closed'], ['draft', 'closed']]);
    if (!order.first_confirmed_at) refuseState({ ...order, status: 'draft' }, 'close');
    await countingRequests(ctx, side, id, async () => {
      await takeAtEnd(ctx, side.object, id, 'closed');
      await endLines(ctx, side, id);
    });
  }, { require: true });
};
export const closeSalesOrder = (_input: unknown, ctx: SalesButton) => close(ctx, SALES_ORDER, SALES);
export const closePurchaseOrder = (_input: unknown, ctx: PurchaseButton) => close(ctx, PURCHASE_ORDER, PURCHASING);

/** Rule 32: as Close, for good, and only while nothing has been delivered. What was delivered and reversed is no longer in that quantity. */
const cancel = async (ctx: OrderButton, side: OrderSide, capability: string, reason?: 'received') => {
  const id = pressedOn(ctx, capability);
  return ctx.api.transaction(async () => {
    const { order_number: document } = await takeOwn(ctx, side.object, id, [['confirmed', 'cancelled'], ['draft', 'cancelled']]);
    const [moved] = await rowsOf(ctx, `${side.object}_line`).find({ where: { [side.field]: id, delivered_quantity: { $gt: 0 } }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 1 });
    if (moved) {
      const item = (await byId(ctx, 'erp_item', [moved.item])).get(moved.item)!;
      const params = { document, line: String(moved.line_number), item: item.code, delivered: inDecimals(whole(moved.delivered_quantity), Number(item.decimals)) };
      throw { code: 'ORDER_HAS_MOVED', ...(reason ? { reason } : {}), params };
    }
    if (side.object === 'erp_purchase_order') {
      await billedAtCancel(ctx, id, document);
      await refuseReceived(ctx, id);
    }
    await countingRequests(ctx, side, id, async () => {
      await takeAtEnd(ctx, side.object, id, 'cancelled');
      await endLines(ctx, side, id);
    });
  }, { require: true });
};
export const cancelSalesOrder = (_input: unknown, ctx: SalesButton) => cancel(ctx, SALES_ORDER, SALES);
export const cancelPurchaseOrder = (_input: unknown, ctx: PurchaseButton) => cancel(ctx, PURCHASE_ORDER, PURCHASING, 'received');

/**
 * Rule 30: the order keeps its number, its quantities and its reservations, and nothing moves for it until it is confirmed again. A closed order is
 * live again from then on, so what was given up is open again. What Close released stays free until the next Confirm. Its lines say that it is reopened,
 * so that nobody picks them for a delivery or a receipt until then. The lines of a closed purchase order ask for their request lines anew (rule 46): what Close gave up, another order can have ordered meanwhile.
 */
const reopen = async (ctx: OrderButton, side: OrderSide, capability: string) => {
  const id = pressedOn(ctx, capability);
  const Line = rowsOf(ctx, `${side.object}_line`);
  return ctx.api.transaction(async () => {
    const order = await takeOwn(ctx, side.object, id, [['confirmed', 'draft'], ['closed', 'draft']], 'reopen');
    // One by one and by their numbers, as Confirm writes them.
    const writeLines = async () => {
      for (const line of (await Line.find({ where: { [side.field]: id, confirmed: true }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 1000 })) as OrderLine[]) {
        const open = order.was === 'closed' && openOn(line, order);
        await Line.update({ id: line.id, reopened: true, ...(order.was === 'closed' && side.object === 'erp_purchase_order' ? { asks_request_anew: true } : {}), ...(open ? { ...toBillOn({ ...line, open_quantity: fromWhole(open) }), open_quantity: fromWhole(open) } : {}) });
      }
    };
    await (order.was === 'closed' ? countingRequests(ctx, side, id, writeLines) : writeLines());
    // Of an order that was confirmed nothing changes by it, but one from before an update can still have the old value.
    await writeHowFarBilled(ctx, side.object, id);
  }, { require: true });
};
export const reopenSalesOrder = (_input: unknown, ctx: SalesButton) => reopen(ctx, SALES_ORDER, SALES);
export const reopenPurchaseOrder = (_input: unknown, ctx: PurchaseButton) => reopen(ctx, PURCHASE_ORDER, PURCHASING);
