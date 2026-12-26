import type { AppRecord } from '@objectstack/spec/data';
import { divided, fromCoins, inCoins } from '../amounts.js';
import type { Ctx, Row } from '../context.js';
import type { AnyOrder } from '../goods/orders.js';
import type { Confirmed } from '../orders/confirm-order.js';
import type { OrderSide } from '../orders/order-buttons.js';
import { totalOf } from '../orders/pricing.js';
import { whole } from '../quantities.js';
import { byId } from '../records.js';
import { sumOf, taxOf } from './amounts.js';

/**
 * Tax, payment terms and deposit on orders: rules 53, 54 and 61 of docs/stages/03/design.md, and what *Upgrading* there says of orders from before. What the hooks of the orders and their lines
 * need is in src/money/tax-on-orders.ts, until these are functions too.
 *
 * - An order keeps the sums that each rate is on, `taxed_by_rate`. So the tax can be worked out where its other lines cannot be read: while a file is imported (see `priceOnLine`).
 * - **An order from before** orders had tax has no *Total with Tax*, not even zero. It gets no tax, whatever is saved on it, until it is confirmed: that Confirm gives each line without a rate
 *   the rate of a new line. Every order that was made since has a number there, and so do its bills know it.
 */

/** What these functions have written to the order, with its total. */
export type OnOrder = Record<string, unknown>;
/** A line as it is saved, with price and amount. A tax rate goes on it. */
type Priced = Record<string, any>;
type Taxed = { amount?: number | null; tax_rate?: string | null };
/** What a customer or supplier, or an item, has for its orders. */
type Named = { tax_rate?: string | null; payment_terms?: string | null };
const partyOf = ({ object }: OrderSide) => (object === 'erp_sales_order' ? 'customer' : 'supplier');

/** The sum of the amounts that each rate is on, by the id of the rate. A line without a rate or an amount counts for nothing. */
export const taxedByRate = (lines: Taxed[], currency: string): Record<string, number> => {
  const sums = new Map<string, bigint>();
  for (const { amount, tax_rate } of lines)
    if (tax_rate && amount != null) sums.set(tax_rate, (sums.get(tax_rate) ?? 0n) + inCoins(amount, currency));
  return Object.fromEntries([...sums].map(([tax_rate, sum]) => [tax_rate, fromCoins(sum, currency)]));
};

/**
 * What the order says of its tax: *Tax*, *Total with Tax*, `taxed_by_rate`, and of a sales order the deposit (rule 61). With the percentages as they are now. The deposit is a part of what the
 * bills will come to, so it goes by the total of the last Confirm once there is one, and not by what was typed since.
 */
export const taxOfOrder = async (ctx: Ctx, taxed: Record<string, number>, total: number, order: Record<string, any>): Promise<Record<string, unknown>> => {
  const { currency } = order;
  const ids = Object.keys(taxed);
  const rates = ids.length ? await ctx.api.object('erp_tax_rate').find({ where: { id: { $in: ids } }, fields: ['id', 'percentage'], limit: 1000 }) : [];
  // A tax comes from the sum that its rate is on, so each sum stands for its lines.
  const { rows } = taxOf(ids.map((tax_rate) => ({ tax_rate, amount: taxed[tax_rate] })), new Map(rates.map(({ id, percentage }) => [id, percentage!])), currency);
  const tax = sumOf(rows.map((row) => row.tax), currency);
  const total_with_tax = sumOf([total, tax], currency);
  const values = { tax, total_with_tax, taxed_by_rate: taxed };
  // Only a sales order has the two.
  if (order.deposit_percent == null && order.deposit_amount == null) return values;
  const percent = Math.round(Number(order.deposit_percent ?? 0) * 100);
  return { ...values, deposit_amount: percent > 0 ? fromCoins(divided(inCoins(order.confirmed_total_with_tax ?? total_with_tax, currency) * BigInt(percent), 10000n), currency) : null };
};

/** Rule 53: the rate of the customer or supplier, else that of the item, else none. An inactive rate too: that only keeps it from being chosen. */
export const rateOfNewLine = (party: Named | null | undefined, item: Named | undefined): string | null => party?.tax_rate || item?.tax_rate || null;

/** What Copy takes over of the order itself, beside what stage 2 takes. A field is on the new order before `taxOnCopy` runs. */
export const COPIED_WITH_ORDER = {
  erp_sales_order: ['payment_terms', 'deposit_percent'],
  erp_purchase_order: ['payment_terms'],
} as const satisfies Record<OrderSide['object'], readonly string[]>;

/**
 * For Confirm, after the order is read and checked and before anything is reserved. Tax and totals are worked out anew, with the percentages as they are now. What it puts into `onOrder` is written
 * to the order.
 *
 * It refuses another rate on a line of which something is billed (rule 31), or one line would be billed at two rates: the hook of the line lets one pass that was entered before the bill. A line
 * from before has kept nothing, so it can get its first rate here.
 */
export const taxAtConfirm = async (ctx: Ctx, side: OrderSide, { order, confirmed, onOrder }: { order: AnyOrder; confirmed: Confirmed[]; onOrder: OnOrder }) => {
  const of = order as Row;
  if (of.total_with_tax == null) {
    const party = partyOf(side);
    const whose: Named = (await byId(ctx, `erp_${party}`, [of[party]])).get(of[party])!;
    const bare = confirmed.filter(({ line }) => !line.tax_rate);
    const items = whose.tax_rate ? new Map<string, Named>() : await byId(ctx, 'erp_item', bare.map(({ line }) => line.item), ['tax_rate']);
    for (const { line, next } of bare) next.tax_rate = rateOfNewLine(whose, items.get(line.item));
    if (!of.payment_terms && whose.payment_terms) onOrder.payment_terms = whose.payment_terms;
  }
  const other = confirmed.find(({ line }) => line.confirmed_quantity != null && whole(line.billed_quantity ?? 0) > 0 && (line.tax_rate || null) !== (line.confirmed_tax_rate || null))?.line;
  if (other) {
    const billedAt = other.confirmed_tax_rate && (await byId(ctx, 'erp_tax_rate', [other.confirmed_tax_rate], ['name'])).get(other.confirmed_tax_rate);
    throw { code: 'LINE_KEEPS_TAX_RATE', reason: billedAt ? 'confirm' : 'confirm_without', params: { document: of[side.number], line: String(other.line_number), ...(billedAt ? { tax_rate: billedAt.name } : {}) } };
  }
  const taxed = taxedByRate(confirmed.map(({ line, next }) => ({ amount: line.amount, tax_rate: next.tax_rate || line.tax_rate })), of.currency);
  Object.assign(onOrder, await taxOfOrder(ctx, taxed, totalOf(confirmed.map(({ line }) => line.amount), of.currency), { ...of, confirmed_total_with_tax: null }));
  if (side.object === 'erp_sales_order') onOrder.confirmed_total_with_tax = onOrder.total_with_tax;
};

/**
 * For Copy, before the new lines are saved: `copies` has one for each of `lines`. A line without a rate has none for a reason, and so has its copy. Only a line of an order from before orders had
 * tax, and one whose rate is inactive by now, gets the rate of a new line. The tax is worked out with the percentages of today. An order without terms has those of the customer or supplier
 * (rule 54), and the hook gives them to its copy.
 */
export const taxOnCopy = async (ctx: Ctx, side: OrderSide, { original, lines, items, made, copies, total, onOrder }: {
  original: Row; lines: Row[]; items: Map<string, AppRecord<'erp_item'>>; made: Row; copies: Priced[]; total: number; onOrder: OnOrder;
}) => {
  const party = partyOf(side);
  const fromBefore = original.total_with_tax == null;
  const whose = (await byId(ctx, `erp_${party}`, [original[party]])).get(original[party]);
  const rates = await byId(ctx, 'erp_tax_rate', lines.map((line) => line.tax_rate));
  for (const [i, line] of copies.entries()) {
    const { tax_rate } = lines[i];
    line.tax_rate = (tax_rate ? rates.get(tax_rate)!.active === false : fromBefore) ? rateOfNewLine(whose, items.get(line.item)) : tax_rate || null;
  }
  Object.assign(onOrder, await taxOfOrder(ctx, taxedByRate(copies, made.currency), total, made));
};

/** For the purchase orders that are made from requests and reorder levels, before the lines are saved. The hook of the order gives it its terms. */
export const taxOnMadeOrder = async (ctx: Ctx, { order, suppliers, priced, total, onOrder }: {
  order: AppRecord<'erp_purchase_order'>; suppliers: Map<string, AppRecord<'erp_supplier'>>; priced: Priced[]; total: number; onOrder: OnOrder;
}) => {
  const items = await byId(ctx, 'erp_item', priced.map((line) => line.item), ['tax_rate']);
  for (const line of priced) line.tax_rate = rateOfNewLine(suppliers.get(order.supplier), items.get(line.item));
  Object.assign(onOrder, await taxOfOrder(ctx, taxedByRate(priced, order.currency!), total, order));
};
