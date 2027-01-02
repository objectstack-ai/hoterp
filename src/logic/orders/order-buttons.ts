import type { ActionContext } from '@objectstack/spec/ui';
import { refuseHeld } from '../approvals/waiting.js';
import { rowsOf, type Ctx, type Row } from '../context.js';
import type { PURCHASE_ORDER, SALES_ORDER } from '../drafts.js';
import { orderLines, takeDocument, takeOrders, writeHowFarBilled, type AnyOrder, type OrderLine, type OrderStatus, type TakenOrder } from '../goods/orders.js';
import { toBillOn } from '../money/to-bill.js';
import { takeOutside, writeOnOrder } from '../outside/ordering.js';
import { pressedBy } from '../pressed.js';
import { requestedBy, writeRequested } from '../requests/requests.js';

/**
 * What every button of an order and of its ticked lines does first: it checks who presses it, and takes the order as steps 1 and 2 of the
 * *Order of writes* in docs/stages/02/design.md have it. For Confirm, Reopen, Close, Cancel, Reserve, Release and Change dates.
 */
export type OrderSide = typeof SALES_ORDER | typeof PURCHASE_ORDER;
export type OrderButton = ActionContext<OrderSide['object'], unknown>;
export type LinesButton = ActionContext<`${OrderSide['object']}_line`, unknown>;

/** The id of the order that the button is on, for a caller who may press it. */
export const pressedOn = (ctx: OrderButton, capability: string): string => {
  pressedBy(ctx, capability);
  return ctx.recordId;
};

/** Refuses with the state that an order is in. `reason` is that of ORDER_IS_DRAFT. */
export const refuseState = ({ order_number: document, status }: Pick<AnyOrder, 'order_number' | 'status'>, reason?: string): never => {
  const code = ({ draft: 'ORDER_IS_DRAFT', confirmed: 'ORDER_ALREADY_CONFIRMED', closed: 'ORDER_IS_CLOSED', cancelled: 'ORDER_IS_CANCELLED' } as Partial<Record<OrderStatus, string>>)[status];
  throw { code, ...(status === 'draft' && reason ? { reason } : {}), params: { document } };
};

/**
 * Step 1: changes the status of the order from the first of these states that it has, or refuses with the state it is in. Answers the order as it is
 * then, and as `was` the state it had. `reason` is that of ORDER_IS_DRAFT. An order that waits for an approval is refused; Confirm has its own `refuse` for it, and its own `take`.
 */
export const takeOwn = async (
  ctx: Ctx, object: OrderSide['object'], id: string, moves: [from: OrderStatus, to: OrderStatus][], reason?: string, refuse = (order: AnyOrder) => refuseHeld(ctx, object, order, 'order_number'),
  take = (from: OrderStatus, to: OrderStatus) => takeDocument(ctx, object, id, from, to),
): Promise<AnyOrder & { was: OrderStatus }> => {
  for (let tries = 1; ; tries++) {
    let was: OrderStatus | undefined;
    for (const [from, to] of moves) if (!was && (await take(from, to))) was = from;
    const order = (await rowsOf(ctx, object).findOne({ where: { id } })) as AnyOrder | null;
    if (!order) throw { code: 'DOCUMENT_NOT_FOUND' };
    if (was) {
      await refuse(order);
      return { ...order, was };
    }
    if (!moves.some(([from]) => from === order.status)) return refuseState(order, reason);
    // Somebody else brought it into one of these states since it was asked for them. Refused now, *Confirm* would say that the order is a draft and has to be confirmed.
    if (tries === 100) throw { code: 'DOCUMENT_BUSY', params: { document: order.order_number } };
  }
};

/** Rule 32, step 5: nothing on the lines of this order is open any more, nor reserved, because no more is reserved than is open. So what was kept is all there is to bill. */
export const endLines = async (ctx: Ctx, { object, field }: OrderSide, id: string) => {
  const Line = rowsOf(ctx, `${object}_line`);
  for (const line of await Line.find({ where: { [field]: id, open_quantity: { $gt: 0 } }, limit: 1000 }))
    await Line.update({ id: line.id, ...toBillOn({ ...line, open_quantity: 0 } as Row), open_quantity: 0, ...(object === 'erp_sales_order' ? { reserved_quantity: 0 } : {}) });
  await writeHowFarBilled(ctx, object, id);
};

/** The ticked lines, whose orders are taken in one of these states, each with its `order`. A line that somebody has just deleted is refused. */
export const takeTicked = async (ctx: Ctx, { object, field }: OrderSide, ids: string[], states: OrderStatus[], reason?: string): Promise<(OrderLine & { order: TakenOrder })[]> => {
  const named = await orderLines(ctx, `${object}_line`, ids);
  const orders = await takeOrders(ctx, [{ object, ids: [...named.values()].map((line) => line[field]), states }]);
  const lines = await orderLines(ctx, `${object}_line`, ids);
  if (lines.size !== new Set(ids).size) throw { code: 'DOCUMENT_NOT_FOUND' };
  for (const order of orders.values()) if (order.ready) await refuseHeld(ctx, object, order, 'order_number');
  return [...lines.values()].map((line) => {
    const order = orders.get(line[field])!;
    if (!order.ready) refuseState(order, reason);
    return { ...line, order };
  });
};

/**
 * Rule 46: *ordered* on a request line changes with the status of an order that names it, and so does *on order* of an outside operation (rule 278 of
 * docs/stages/05/design.md). Runs what the button writes to the order's lines between taking those and writing them, after the order `id` is taken. A sales order
 * names none.
 */
export const countingRequests = async (ctx: Ctx, { object }: OrderSide, id: string, write: () => Promise<void>) => {
  if (object !== 'erp_purchase_order') return write();
  const requested = await requestedBy(ctx, id);
  const outside = await takeOutside(ctx, [id]);
  await write();
  await writeRequested(ctx, requested);
  await writeOnOrder(ctx, outside);
};
