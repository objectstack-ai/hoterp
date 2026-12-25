import { ON_ORDER, ON_ORDER_REFUSALS } from '../outside/ordering.js';
import type { PURCHASE_ORDER, SALES_ORDER } from './drafts.js';
import { ORDERS, type OrderStatus } from './orders.js';
import { POSTING_REFUSALS, postingBody } from './posting.js';
import { REQUESTED } from './requests.js';
import { RESERVING } from './reserving.js';

/**
 * What every button of an order and of its ticked lines does first: it checks who presses it, and takes the order as steps 1 and 2 of the
 * *Order of writes* in docs/stages/02/design.md have it. For Confirm, Reopen, Close, Cancel, Reserve, Release and Change dates. ⛔ Never copy it by hand.
 *
 * An action body has the system's rights. So it checks for the caller that they may see the record, which the platform read as the caller for
 * `ctx.record`, or the ticked lines, which it refuses by itself when one is not theirs to read; and that they hold the capability.
 */
export interface OrderButtons {
  /** The id of the order that the button is on, for a caller who may press it. */
  pressedOn(capability: string): string;
  /** Refuses whoever may not press a button on these ticked lines, which `TICKED` of src/actions/ticked.ts answers. */
  mayPressOn(ticked: string[], capability: string): void;
  /**
   * Step 1: changes the status of the order from the first of these states that it has, or refuses with the state it is in. Answers the order as it is
   * then, and as `was` the state it had. `reason` is that of ORDER_IS_DRAFT.
   */
  takeOwn(id: string, moves: [from: OrderStatus, to: OrderStatus][], reason?: string): Promise<Record<string, unknown> & { was: OrderStatus }>;
  /** Refuses with the state that an order is in. */
  refuseState(order: { order_number: string; status: OrderStatus }, reason?: string): never;
  /** Rule 32, step 5: nothing on the lines of this order is open any more, nor reserved, because no more is reserved than is open. */
  endLines(id: string): Promise<void>;
  /** The ticked lines, whose orders are taken in one of these states, each with its `order`. A line that somebody has just deleted is refused. */
  takeTicked(ids: string[], states: OrderStatus[], reason?: string): Promise<(Record<string, unknown> & { order: Record<string, unknown> })[]>;
}

export type OrderSide = typeof SALES_ORDER | typeof PURCHASE_ORDER;

const ORDER_BUTTONS = ({ object, field }: OrderSide) => `
const Order = ctx.api.object('${object}');
const Line = ctx.api.object('${object}_line');
const mayPress = (capability) => { if (!callerMay(capability)) throw { code: 'NOT_ALLOWED' }; };
const pressedOn = (capability) => {
  if (!ctx.user || !ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };
  mayPress(capability);
  return ctx.recordId;
};
const mayPressOn = (ticked, capability) => {
  if (!ctx.user || !ticked.length) throw { code: 'DOCUMENT_NOT_FOUND' };
  mayPress(capability);
};
const refuseState = ({ order_number: document, status }, reason) => {
  const code = { draft: 'ORDER_IS_DRAFT', confirmed: 'ORDER_ALREADY_CONFIRMED', closed: 'ORDER_IS_CLOSED', cancelled: 'ORDER_IS_CANCELLED' }[status];
  throw { code, ...(status === 'draft' && reason ? { reason } : {}), params: { document } };
};
const takeOwn = async (id, moves, reason) => {
  let was;
  for (const [from, to] of moves) if (!was && (await takeDocument('${object}', id, from, to))) was = from;
  const order = await Order.findOne({ where: { id } });
  if (!order) throw { code: 'DOCUMENT_NOT_FOUND' };
  if (!was) refuseState(order, reason);
  return { ...order, was };
};
const endLines = async (id) => {
  for (const line of await Line.find({ where: { ${field}: id, open_quantity: { $gt: 0 } }, limit: 1000 }))
    await Line.update({ id: line.id, ...toBillOn({ ...line, open_quantity: 0 }), open_quantity: 0${object === 'erp_sales_order' ? ', reserved_quantity: 0' : ''} });
};
const takeTicked = async (ids, states, reason) => {
  const named = await orderLines('${object}_line', ids);
  const orders = await takeOrders([{ object: '${object}', ids: [...named.values()].map((line) => line.${field}), states }]);
  const lines = await orderLines('${object}_line', ids);
  if (lines.size !== new Set(ids).size) throw { code: 'DOCUMENT_NOT_FOUND' };
  return [...lines.values()].map((line) => {
    const order = orders.get(line.${field});
    if (!order.ready) refuseState(order, reason);
    return { ...line, order };
  });
};
`;

/**
 * The body of such a button: the posting routine, the texts about orders, and the button's own source. On a purchase order also what is ordered of the
 * request lines that its lines name: `requestedBy(id)` after the order is taken, and `writeRequested` after its lines are written. Then the same for outside work:
 * `takeOutside` and `writeOnOrder` of src/outside/ordering.ts.
 */
export const orderButtonBody = (side: OrderSide, source: string) =>
  postingBody(ORDERS + RESERVING + (side.object === 'erp_purchase_order' ? REQUESTED + ON_ORDER : '') + ORDER_BUTTONS(side) + source);

/**
 * Rule 46: *ordered* on a request line changes with the status of an order that names it, and so does *on order* of an outside operation (rule 278 of
 * docs/stages/05/design.md). Puts what the button writes to the order's lines between taking those and writing them, after the order `id` is taken. A sales order
 * names none.
 */
export const countingRequests = (side: OrderSide, source: string) =>
  side.object === 'erp_purchase_order' ? `const requested = await requestedBy(id);
  const outside = await takeOutside([id]);
  ${source}
  await writeRequested(requested);
  await writeOnOrder(outside);` : source;

/** What these texts and the posting routine may refuse with. Every button of an order declares them, because the platform asks for each code that is in the body. */
export const ORDER_BUTTON_REFUSALS = [
  ...POSTING_REFUSALS,
  'DOCUMENT_NOT_FOUND',
  'NOT_ALLOWED',
  'DOCUMENT_BUSY',
  'ORDER_IS_DRAFT',
  'ORDER_ALREADY_CONFIRMED',
  'ORDER_IS_CLOSED',
  'ORDER_IS_CANCELLED',
  ...ON_ORDER_REFUSALS,
] as const;
