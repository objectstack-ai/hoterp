import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx } from '../context.js';
import { byId } from '../records.js';

/** Goods for customers on hold: rule 85 of docs/stages/03/design.md. ⛔ Not together with credit.ts: whoever moves goods is not even shown a button whose script names a price. */

/** Whether the accounts manager lets this order go ahead. Confirm takes the approval back when the order is confirmed for more (creditAtConfirm). */
export const isApproved = (order: Partial<Pick<AppRecord<'erp_sales_order'>, 'credit_approved_total'>>) => order.credit_approved_total != null;

/** Those of these customers who are on hold, by id, with their names. */
const onHold = async (ctx: Ctx, customers: (string | null | undefined)[]) =>
  new Map([...(await byId(ctx, 'erp_customer', customers, ['name', 'on_hold']))].filter(([, customer]) => customer.on_hold).map(([id, { name }]) => [id, name]));

/** For Post of a delivery that is no return: nothing leaves for a customer on hold, but for an order that is approved. `orders` are those behind its lines. */
export const refuseDeliveryOnHold = async (ctx: Ctx, document: string, orders: Pick<AppRecord<'erp_sales_order'>, 'customer' | 'order_number' | 'credit_approved_total'>[]) => {
  const waiting = orders.filter((order) => !isApproved(order));
  const held = await onHold(ctx, waiting.map((order) => order.customer));
  const [first] = held;
  if (!first) return;
  const own = waiting.filter((order) => order.customer === first[0]).map((order) => order.order_number!);
  throw { code: 'CUSTOMER_ON_HOLD', params: { document, customer: first[1], orders: [...new Set(own)].sort().join(', ') } };
};

/** For Post of a stock movement: no issue with the reason sale for a customer on hold. There is no order that could be approved. */
export const refuseIssueOnHold = async (ctx: Ctx, movement: Pick<AppRecord<'erp_stock_movement'>, 'movement_type' | 'reason' | 'customer' | 'movement_number'>) => {
  if (movement.movement_type !== 'issue' || movement.reason !== 'sale') return;
  const [first] = await onHold(ctx, [movement.customer]);
  if (first) throw { code: 'CUSTOMER_ON_HOLD', reason: 'no_order', params: { document: movement.movement_number!, customer: first[1] } };
};

/**
 * For the job of rule 43, which reserves what has become free: the ids of those of these orders that it passes over. *Reserve* by hand and goods that were bought for an order (rule 45) still reserve,
 * and nothing that is reserved is taken away.
 */
export const passedOver = async (ctx: Ctx, orders: string[]): Promise<Set<string>> => {
  const some = [...(await byId(ctx, 'erp_sales_order', orders, ['customer', 'credit_approved_total'])).values()];
  const held = await onHold(ctx, some.map((order) => order.customer));
  return new Set(some.filter((order) => held.has(order.customer) && !isApproved(order)).map((order) => order.id));
};
