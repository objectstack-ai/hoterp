import type { AppRecord } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import { refuseWaiting } from '../approvals/waiting.js';
import type { Ctx } from '../context.js';
import { orderLineQuantity } from '../orders/line-quantity.js';
import { pressedBy } from '../pressed.js';
import { allOf, byId } from '../records.js';
import { unitsOf } from '../requests/requests.js';
import { approvedTotal } from './approved-total.js';
import { rateOfNewLine, taxedByRate } from './tax-on-orders.js';

type SalesOrder = AppRecord<'erp_sales_order'>;

/**
 * What Confirm would hold the order against, see `approvedTotal`: with the percentages of now, as Confirm takes them. An order from before orders had tax has none until it is confirmed, and gets the tax
 * rates of new lines then (rule 53): so the approval is for that total.
 */
const totalAtConfirm = async (ctx: Ctx, order: SalesOrder) => {
  const fromBefore = order.total_with_tax == null;
  const lines = await allOf(ctx, 'erp_sales_order_line', { sales_order: order.id, ...(fromBefore ? {} : { billed_quantity: { $gt: 0 } }) }, [
    'line_number', 'item', 'quantity', 'unit', 'base_unit', 'base_units_per_unit', 'base_quantity', 'confirmed', 'unit_changed', 'price', 'discount', 'amount', 'tax_rate', 'billed_quantity',
  ]);
  const items = await byId(ctx, 'erp_item', lines.map((line) => line.item), ['code', 'base_unit', 'decimals', 'tax_rate']);
  if (fromBefore) {
    const customer = (await byId(ctx, 'erp_customer', [order.customer], ['tax_rate'])).get(order.customer);
    for (const line of lines) line.tax_rate ||= rateOfNewLine(customer, items.get(line.item));
  }
  const units = await unitsOf(ctx, lines.filter((line) => line.unit !== line.base_unit).map((line) => line.item));
  return approvedTotal(ctx, {
    currency: order.currency!, total: Number(order.total ?? 0), taxed: fromBefore ? taxedByRate(lines, order.currency!) : (order.taxed_by_rate ?? {}) as Record<string, number>,
    // A line that Confirm would refuse stays as it is.
    lines: lines.map((line) => {
      const { refusal, ...quantities } = orderLineQuantity(line as Parameters<typeof orderLineQuantity>[0], items.get(line.item) as Parameters<typeof orderLineQuantity>[1], units.get(`${line.item}|${line.unit}`) as { base_units_per_unit: number } | undefined);
      return refusal ? line : { ...line, ...quantities };
    }),
  });
};

/** The order of the button, held, as whoever saves one of its lines, confirms or reopens it does. What they wrote is read after that. */
const takeOrder = async (ctx: ActionContext<'erp_sales_order', unknown>, states: SalesOrder['status'][]) => {
  const Order = ctx.api.object('erp_sales_order');
  const where = { id: ctx.recordId };
  const found = await Order.findOne({ where });
  if (!found) throw { code: 'DOCUMENT_NOT_FOUND' };
  const { status, order_number: document } = found;
  if (!states.includes(status)) throw { code: status === 'cancelled' ? 'ORDER_IS_CANCELLED' : 'ORDER_IS_CLOSED', params: { document: document! } };
  if ((await Order.update({ status }, { multi: true, where: { ...where, status } })) !== 1) throw { code: 'ORDER_JUST_CHANGED', params: { document: document! } };
  const order = (await Order.findOne({ where }))!;
  await refuseWaiting(ctx, 'erp_sales_order', order, 'order_number');
  return order;
};

/**
 * *Approve Credit* on a sales order. It is for the total with tax that Confirm would give the order now, and holds until one has a higher one. On a confirmed order it lets the goods go although the customer is on
 * hold, and the job of rule 43 serves it again.
 */
export const approveCredit = async (_input: unknown, ctx: ActionContext<'erp_sales_order', unknown>) => {
  pressedBy(ctx, 'erp_manage_money');
  await ctx.api.transaction(async () => {
    const order = await takeOrder(ctx, ['draft', 'confirmed']);
    await ctx.api.object('erp_sales_order').update({
      id: order.id, credit_approved_total: await totalAtConfirm(ctx, order), credit_approved_by: ctx.user!.id, credit_approved_at: new Date().toISOString(),
    });
  }, { require: true });
};

/**
 * *Take Approval Back*: from now on nobody approved the order, for its next Confirm and, while the customer is on hold, for its next delivery. What was confirmed and delivered stays.
 * A closed order keeps its approval, because somebody may reopen it. So it can be taken back there too.
 */
export const takeApprovalBack = async (_input: unknown, ctx: ActionContext<'erp_sales_order', unknown>) => {
  pressedBy(ctx, 'erp_manage_money');
  await ctx.api.transaction(async () => {
    const order = await takeOrder(ctx, ['draft', 'confirmed', 'closed']);
    if (order.credit_approved_total == null) throw { code: 'CREDIT_NOT_APPROVED', params: { document: order.order_number! } };
    await ctx.api.object('erp_sales_order').update({ id: order.id, credit_approved_total: null, credit_approved_by: null, credit_approved_at: null });
  }, { require: true });
};
