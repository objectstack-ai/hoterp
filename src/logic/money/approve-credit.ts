import type { AppRecord } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import type { Ctx } from '../context.js';
import { pressedBy } from '../pressed.js';
import { allOf, byId } from '../records.js';
import { sumOf, taxOn } from './amounts.js';

type SalesOrder = AppRecord<'erp_sales_order'>;

/**
 * The total with tax that a draft would be confirmed with. An order from before orders had tax has none until it is confirmed, and gets the tax rates of new lines then (rule 53): so the approval is for
 * that total.
 */
const totalWithTax = async (ctx: Ctx, order: SalesOrder) => {
  const { currency } = order;
  if (order.status === 'confirmed') return Number(order.confirmed_total_with_tax ?? order.total ?? 0);
  if (order.total_with_tax != null) return Number(order.total_with_tax);
  const lines = await allOf(ctx, 'erp_sales_order_line', { sales_order: order.id }, ['item', 'amount', 'tax_rate']);
  const customer = (await byId(ctx, 'erp_customer', [order.customer], ['tax_rate'])).get(order.customer)!;
  const items = await byId(ctx, 'erp_item', lines.map((line) => line.item), ['tax_rate']);
  const taxed = new Map<string, (number | null)[]>();
  for (const { item, amount, tax_rate } of lines) {
    const rate = tax_rate || customer.tax_rate || items.get(item)!.tax_rate;
    if (rate) taxed.set(rate, [...(taxed.get(rate) ?? []), amount]);
  }
  const rates = await byId(ctx, 'erp_tax_rate', [...taxed.keys()], ['percentage']);
  return sumOf([...lines.map((line) => line.amount), ...[...taxed].map(([rate, amounts]) => taxOn(sumOf(amounts, currency), Number(rates.get(rate)!.percentage), currency))], currency);
};

/**
 * *Approve Credit* on a sales order. It is for the total with tax that the order has now, and holds until a Confirm has a higher one. On a confirmed order it lets the goods go although the customer is on
 * hold, and the job of rule 43 serves it again.
 */
export const approveCredit = async (_input: unknown, ctx: ActionContext<'erp_sales_order', unknown>) => {
  pressedBy(ctx, 'erp_manage_money');
  await ctx.api.transaction(async () => {
    const Order = ctx.api.object('erp_sales_order');
    const where = { id: ctx.recordId };
    const found = await Order.findOne({ where });
    if (!found) throw { code: 'DOCUMENT_NOT_FOUND' };
    const { status, order_number: document } = found;
    if (status !== 'draft' && status !== 'confirmed') throw { code: status === 'cancelled' ? 'ORDER_IS_CANCELLED' : 'ORDER_IS_CLOSED', params: { document: document! } };
    // Holds the order, as whoever saves one of its lines, confirms or reopens it does. What they wrote is read after that.
    if ((await Order.update({ status }, { multi: true, where: { ...where, status } })) !== 1) throw { code: 'ORDER_JUST_CHANGED', params: { document: document! } };
    const order = (await Order.findOne({ where }))!;
    await Order.update({ id: order.id, credit_approved_total: await totalWithTax(ctx, order), credit_approved_by: ctx.user!.id, credit_approved_at: new Date().toISOString() });
  }, { require: true });
};
