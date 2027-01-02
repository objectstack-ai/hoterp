import type { AppRecord } from '@objectstack/spec/data';
import { divided, fromCoins, inCoins } from '../amounts.js';
import { isByPerson, rowsOf, type Ctx, type LineHook, type Row } from '../context.js';
import type { itemOfLine, LineOfDraft, PURCHASE_ORDER, SALES_ORDER } from '../drafts.js';
import type { AnyOrder } from '../goods/orders.js';
import type { Confirmed } from '../orders/confirm-order.js';
import type { OrderSide } from '../orders/order-buttons.js';
import type { PricedLine } from '../orders/price-on-line.js';
import { totalOf } from '../orders/pricing.js';
import { whole } from '../quantities.js';
import { byId, inChunks } from '../records.js';
import { sumOf, taxOf } from './amounts.js';

/**
 * Tax, payment terms and deposit on orders: rules 53, 54 and 61 of docs/stages/03/design.md, and what *Upgrading* there says of orders from before.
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
const partyOf = ({ object }: Pick<OrderSide, 'object'>) => (object === 'erp_sales_order' ? 'customer' : 'supplier');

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

type Order = typeof SALES_ORDER | typeof PURCHASE_ORDER;

/**
 * For the hook of an order's line, after `priceOnLine`, which answers `priced`, and the order is held. It writes the totals of the order, without tax too.
 *
 * - A new line gets the rate that `rateOfNewLine` says, unless one is entered. So does a line whose item a person changes without entering another rate with that: a form may send every field, so
 *   a rate that comes along unchanged is no new one. Otherwise a rate that a person empties stays empty.
 * - While something of a line is billed, its rate stays (rule 31). That of a line from before can be chosen all the same, because what counts as billed of it was settled outside. A rate that was
 *   entered before the bill can still be set back to the one of the last Confirm, which the bill has: with any other the order is not confirmed, see `taxAtConfirm`.
 */
export const taxOnOrderLine = async (ctx: LineHook, { line, before }: LineOfDraft, item: Awaited<ReturnType<typeof itemOfLine>>, { object, number }: Order, priced?: PricedLine) => {
  if (!priced) return;
  const { order, others, amount, total } = priced;
  const fromBefore = order.total_with_tax == null;
  if (item) {
    const [now, was] = [line.tax_rate || null, before?.tax_rate || null];
    const confirmed = before?.confirmed_quantity == null ? undefined : before.confirmed_tax_rate || null;
    if (before && !fromBefore && now !== was && now !== confirmed && whole(before.billed_quantity ?? 0) > 0)
      throw { code: 'LINE_KEEPS_TAX_RATE', params: { document: order[number], line: String(line.line_number) } };
    // Whoever has a rate that is inactive by now keeps it, or gets the confirmed one back. Nobody gets one anew, by hand or from a file.
    const chosen = now && now !== was && now !== confirmed ? await ctx.api.object('erp_tax_rate').findOne({ where: { id: now } }) : null;
    if (chosen && chosen.active === false) throw { code: 'TAX_RATE_INACTIVE', params: { tax_rate: chosen.name } };
    if ((!before || line.item !== before.item) && (!now || now === was)) {
      const party = partyOf({ object });
      ctx.input.tax_rate = line.tax_rate = rateOfNewLine(await rowsOf(ctx, `erp_${party}`).findOne({ where: { id: order[party] } }), item);
    }
  }
  const totals: Record<string, unknown> = { total };
  if (!fromBefore) {
    const lines: Taxed[] = others ?? [
      ...Object.entries<number>(order.taxed_by_rate ?? {}).map(([tax_rate, amount]) => ({ tax_rate, amount })),
      ...(before?.amount == null ? [] : [{ tax_rate: before.tax_rate, amount: -before.amount }]),
    ];
    Object.assign(totals, await taxOfOrder(ctx, taxedByRate([...lines, { amount, tax_rate: line.tax_rate }], order.currency), total, order));
  }
  const text = (sums: unknown) => JSON.stringify(Object.entries(sums ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)));
  const same = (field: string) => (field === 'taxed_by_rate' ? text(totals[field]) === text(order[field])
    : (order[field] == null) === (totals[field] == null) && Number(order[field]) === Number(totals[field]));
  if (!Object.keys(totals).every(same)) await rowsOf(ctx, object).update(totals, { multi: true, where: { id: order.id } });
};

/** The lines that get another rate, by that. */
type Anew = Map<string | null, string[]>;
/**
 * One statement for the lines that get the same rate: one by one, 500 take most of the 30 seconds. The second field lets them pass their hook by. ⛔ Its value is a new one each time: if a line had it
 * already, the hook would run in here, and the platform puts what a hook writes for one line of a statement, such as its unit, into all of them.
 */
const writeRates = async (ctx: Ctx, object: string, anew: Anew) => {
  const rate_found = Date.now() + ' ' + Math.random();
  for (const [tax_rate, ids] of anew)
    for (const some of inChunks(ids, 100)) await rowsOf(ctx, `${object}_line`).update({ tax_rate, rate_found }, { multi: true, where: { id: { $in: some } } });
};

/**
 * For the hook of an order, last.
 *
 * - **Payment terms** come from the customer or supplier on a new order, and when that changes. A person may empty them: a bill then takes those of the customer or supplier.
 * - When a draft gets another customer or supplier, every line takes a rate anew. The prices stay (rule 30).
 * - A draft that is saved takes the percentages of its rates as they are now, and another deposit its amount.
 */
export const taxOnOrder = async (ctx: LineHook, { id, before }: { id?: string; before: any }, { object, field }: Order) => {
  if (ctx.event !== 'beforeInsert' && !(ctx.event === 'beforeUpdate' && isByPerson(ctx))) return;
  const party = partyOf({ object });
  const next = { ...before, ...ctx.input };
  const other = !before || next[party] !== before[party];
  const whose = other && next[party] ? await rowsOf(ctx, `erp_${party}`).findOne({ where: { id: next[party] } }) : null;
  // An empty text is what a form sends for nothing.
  if (whose && (!next.payment_terms || (before && next.payment_terms === before.payment_terms))) ctx.input.payment_terms = whose.payment_terms ?? null;
  let taxed: Record<string, number> = next.taxed_by_rate ?? {};
  if (before && whose) {
    const Line = rowsOf(ctx, `${object}_line`);
    const lines = await Line.find({ where: { [field]: id }, fields: ['id', 'item', 'amount', 'tax_rate'], orderBy: [{ field: 'id', order: 'asc' }], limit: 5000 });
    const items = await byId(ctx, 'erp_item', whose.tax_rate ? [] : lines.map((line) => line.item), ['tax_rate']);
    const anew: Anew = new Map();
    for (const line of lines) {
      const tax_rate = rateOfNewLine(whose, items.get(line.item));
      if (tax_rate !== (line.tax_rate || null)) anew.set(tax_rate, [...(anew.get(tax_rate) ?? []), line.id!]);
      line.tax_rate = tax_rate;
    }
    await writeRates(ctx, object, anew);
    taxed = taxedByRate(lines, next.currency);
  }
  // A new order that comes with its figures keeps them: those of the demo company are data.
  if (before ? before.total_with_tax != null : next.total_with_tax == null) Object.assign(ctx.input, await taxOfOrder(ctx, taxed, next.total ?? 0, next));
};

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
 * For Confirm of an approver whose page showed another total than Confirm works out: rule 345 of docs/stages/07/design.md. The draft keeps the rates of its lines, the tax and the total of `taxAtConfirm`, so
 * that the page shows them the next time. Nothing is written when somebody has changed the order since it was read. Nobody becomes a writer of the order by it.
 */
export const keepTaxed = (ctx: Ctx, { object }: OrderSide, { order, confirmed, onOrder, last_changed }: { order: AnyOrder; confirmed: Confirmed[]; onOrder: OnOrder; last_changed: unknown }) =>
  ctx.api.transaction(async () => {
    const total = totalOf(confirmed.map(({ line }) => line.amount), order.currency);
    const values = { total, ...(await taxOfOrder(ctx, onOrder.taxed_by_rate as Record<string, number>, total, order)), ...(onOrder.payment_terms ? { payment_terms: onOrder.payment_terms } : {}) };
    if ((await rowsOf(ctx, object).update(values, { multi: true, where: { id: order.id, status: 'draft', updated_at: last_changed } })) !== 1) return;
    const anew: Anew = new Map();
    for (const { line, next } of confirmed) if (next.tax_rate && next.tax_rate !== line.tax_rate) anew.set(next.tax_rate, [...(anew.get(next.tax_rate) ?? []), line.id]);
    await writeRates(ctx, object, anew);
  }, { require: true });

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

/** For orders that are made from requests, reorder levels and blanket orders, before the lines are saved. `whose` is the customer or supplier. The hook of the order gives it its terms. */
export const taxOnMadeOrder = async (ctx: Ctx, { order, whose, priced, total, onOrder }: {
  order: Pick<AppRecord<'erp_purchase_order'>, 'currency'>; whose: Named | undefined; priced: Priced[]; total: number; onOrder: OnOrder;
}) => {
  const items = await byId(ctx, 'erp_item', priced.map((line) => line.item), ['tax_rate']);
  for (const line of priced) line.tax_rate = rateOfNewLine(whose, items.get(line.item));
  Object.assign(onOrder, await taxOfOrder(ctx, taxedByRate(priced, order.currency!), total, order));
};
