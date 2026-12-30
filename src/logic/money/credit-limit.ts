import type { AppRecord } from '@objectstack/spec/data';
import { callerMay, type Ctx } from '../context.js';
import { dayText } from '../days.js';
import type { GoodsLine } from '../goods/documents.js';
import type { AnyOrder, OrderLine, TakenOrder } from '../goods/orders.js';
import type { Confirmed } from '../orders/confirm-order.js';
import { totalOf } from '../orders/pricing.js';
import { byId } from '../records.js';
import { refuseAll } from '../refusals.js';
import type { CheckedLine } from '../stock/lines.js';
import { inWords } from './amounts.js';
import { approvedTotal, type LineAsConfirmed } from './approved-total.js';
import { companyCurrency } from './currency.js';
import { exposureOf, inCompany, type OrderToBe } from './exposure.js';
import type { OnOrder } from './tax-on-orders.js';

/**
 * The credit of a customer: rule 85 of docs/stages/03/design.md. Confirm refuses an order for a customer who is on hold or would owe more than the limit, and goods do not leave for a customer on hold,
 * unless the accounts manager approved the order.
 *
 * ⛔ What only moves goods uses nothing of `creditAtConfirm`: a clerk's button has no use for a credit limit. The build leaves out of a script what its function does not use.
 */
type SalesOrder = AppRecord<'erp_sales_order'>;

/** Whether the accounts manager lets this order go ahead. Confirm takes the approval back when the order is confirmed for more. */
const isApproved = (order: Pick<SalesOrder, 'credit_approved_total'>) => order.credit_approved_total != null;
/** Those of these customers who are on hold, by id, with their names. */
const onHold = async (ctx: Ctx, customers: (string | null | undefined)[]) =>
  new Map([...(await byId(ctx, 'erp_customer', customers, ['name', 'on_hold']))].filter(([, customer]) => customer.on_hold).map(([id, { name }]) => [id, name]));

/**
 * For Confirm of a sales order, after `taxAtConfirm`, so that the total with tax is there. An approval holds for a total that is as high as this one, see `approvedTotal`. It goes when the order is
 * confirmed for more without it: that is written to the order. For a customer on hold nothing is said of the limit, which is asked about when the hold is gone.
 */
export const creditAtConfirm = async (ctx: Ctx, { order, confirmed, onOrder }: { order: AnyOrder; confirmed: Confirmed[]; onOrder: OnOrder }) => {
  const of = order as AnyOrder & SalesOrder;
  // As the lines will be.
  const lines = confirmed.map(({ line, next }) => ({ ...line, ...next, id: line.id }));
  if (of.credit_approved_total != null) {
    const counts = await approvedTotal(ctx, {
      currency: of.currency!, total: totalOf(lines.map(({ amount }) => amount), of.currency), taxed: onOrder.taxed_by_rate as Record<string, number>, lines: lines as unknown as LineAsConfirmed[],
    });
    if (counts <= Number(of.credit_approved_total)) return;
  }
  const customer = (await byId(ctx, 'erp_customer', [of.customer], ['name', 'credit_limit', 'on_hold'])).get(of.customer)!;
  const names = { document: of.order_number, customer: customer.name };
  if (customer.on_hold) refuseAll('CREDIT_NOT_ENOUGH', [{ reason: 'on_hold' }], names, null);
  if (customer.credit_limit != null) {
    const today = dayText(of.today);
    // From now on they count with what they say.
    const toBe = { order: of, lines: lines.map((line) => ({ ...line, confirmed_quantity: null })) as unknown as OrderToBe['lines'] };
    const currency = await companyCurrency(ctx);
    const [{ owed, missing }] = await inCompany(ctx, [...(await exposureOf(ctx, [of.customer], toBe)).values()], currency, today);
    if (missing) throw { code: 'EXCHANGE_RATE_MISSING', params: { currency: missing, date: today } };
    const limit = Number(customer.credit_limit);
    // Whoever may not see the credit of customers reads that the order is above the limit, and neither amount. The platform keeps Confirm from nobody for a field that its code reads.
    const seen = callerMay(ctx, 'erp_see_credit');
    const above = seen ? { reason: 'over_limit', params: { owed: inWords(owed, currency), limit: inWords(limit, currency) } } : { reason: 'over_limit_unseen' };
    if (owed > limit) refuseAll('CREDIT_NOT_ENOUGH', [above], seen ? { ...names, currency } : names, null);
  }
  if (of.credit_approved_total != null) Object.assign(onOrder, { credit_approved_total: null, credit_approved_by: null, credit_approved_at: null });
};

/** For Post of a delivery that is no return, after the document and its orders are read. Nothing leaves for a customer on hold, but for an order that was approved. */
export const holdAtDelivery = async (ctx: Ctx, { document, checked, orders, named }: { document: string; checked: CheckedLine<GoodsLine>[]; orders: Map<string, TakenOrder>; named: Map<string, OrderLine> }) => {
  const behind = new Set(checked.map(({ line }) => orders.get(named.get(line.order_line!)!.sales_order as string)! as TakenOrder & SalesOrder));
  const waiting = [...behind].filter((order) => !isApproved(order));
  const [first] = await onHold(ctx, waiting.map((order) => order.customer));
  if (!first) return;
  const own = waiting.filter((order) => order.customer === first[0]).map((order) => order.order_number);
  throw { code: 'CUSTOMER_ON_HOLD', params: { document, customer_name: first[1], orders: own.sort().join(', ') } };
};

/** For Post of a stock movement, after it is read. No issue with the reason sale for a customer on hold: there is no order that could be approved. */
export const holdAtIssue = async (ctx: Ctx, movement: AppRecord<'erp_stock_movement'>) => {
  if (movement.movement_type !== 'issue' || movement.reason !== 'sale') return;
  const [first] = await onHold(ctx, [movement.customer]);
  if (first) throw { code: 'CUSTOMER_ON_HOLD', reason: 'no_order', params: { document: movement.movement_number!, customer_name: first[1] } };
};

/**
 * For the job of rule 43, which reserves what has become free, for each page of what waits. It answers those lines without the ones whose customer is on hold and whose order was not approved. Materials
 * of work orders come here too: they have neither, and stay. *Reserve* by hand and goods that were bought for an order (rule 45) still reserve, and nothing that is reserved is taken away.
 */
export const holdAtSharingOut = async <Line extends { customer?: string | null; sales_order?: string }>(ctx: Ctx, lines: Line[]) => {
  const orders = await byId(ctx, 'erp_sales_order', lines.map((line) => line.sales_order), ['customer', 'credit_approved_total']);
  const held = await onHold(ctx, [...orders.values()].map((order) => order.customer));
  return lines.filter((line) => {
    const order = orders.get(line.sales_order!);
    return !order || !held.has(order.customer) || isApproved(order);
  });
};
