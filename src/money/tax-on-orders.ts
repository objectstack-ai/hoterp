import { DECIMALS_OF } from '../posting/pricing.js';
import { QUANTITIES } from '../posting/quantities.js';
import { PURCHASE_ORDER, SALES_ORDER } from '../posting/drafts.js';
import { AMOUNTS } from './amounts.js';

/**
 * Tax, payment terms and deposit on orders: rules 53, 54 and 61 of docs/stages/03/design.md, and what *Upgrading* there says of orders from before. Source texts, because a body cannot import.
 * ⛔ Never copy them by hand.
 *
 * - An order keeps the sums that each rate is on, `taxed_by_rate`. So the tax can be worked out where its other lines cannot be read: while a file is imported (see `priceOnLine`).
 * - **An order from before** orders had tax has no *Total with Tax*, not even zero. It gets no tax, whatever is saved on it, until it is confirmed: that Confirm gives each line without a rate
 *   the rate of a new line. Every order that was made since has a number there, and so do its bills know it.
 */
type Order = typeof SALES_ORDER | typeof PURCHASE_ORDER;
const partyOf = ({ object }: Order) => (object === 'erp_sales_order' ? 'customer' : 'supplier');

export interface OrderTax {
  /** The sum of the amounts that each rate is on, by the id of the rate. A line without a rate or an amount counts for nothing. */
  taxedByRate(lines: { amount?: number | null; tax_rate?: string | null }[], currency: string): Record<string, number>;
  /** What the order says of its tax: *Tax*, *Total with Tax*, `taxed_by_rate`, and of a sales order the deposit (rule 61). With the percentages as they are now. */
  taxOfOrder(taxed: Record<string, number>, total: number, order: Record<string, unknown>): Promise<Record<string, unknown>>;
  /** Rule 53: the rate of the customer or supplier, else that of the item, else none. An inactive rate too: that only keeps it from being chosen. */
  rateOfNewLine(party: Record<string, unknown> | null, item: Record<string, unknown> | undefined): string | null;
}

/** Goes behind `QUANTITIES` and either `PRICING` or `DECIMALS_OF`. For Copy and *Order* too, whose lines pass the line hook by. */
export const orderTax = ({ object }: Order) => `${AMOUNTS}
const taxedByRate = (lines, currency) => {
  const sums = new Map();
  for (const { amount, tax_rate } of lines)
    if (tax_rate && amount != null) sums.set(tax_rate, (sums.get(tax_rate) ?? 0n) + inCoins(amount, currency));
  return Object.fromEntries([...sums].map(([tax_rate, sum]) => [tax_rate, fromCoins(sum, currency)]));
};
const taxOfOrder = async (taxed, total, order) => {
  const { currency } = order;
  const ids = Object.keys(taxed);
  const rates = ids.length ? await ctx.api.object('erp_tax_rate').find({ where: { id: { $in: ids } }, fields: ['id', 'percentage'], limit: 1000 }) : [];
  // A tax comes from the sum that its rate is on, so each sum stands for its lines.
  const { rows } = taxOf(ids.map((tax_rate) => ({ tax_rate, amount: taxed[tax_rate] })), new Map(rates.map(({ id, percentage }) => [id, percentage])), currency);
  const tax = sumOf(rows.map((row) => row.tax), currency);
  const total_with_tax = sumOf([total, tax], currency);${object === 'erp_sales_order' ? `
  const percent = Math.round(Number(order.deposit_percent ?? 0) * 100);
  const deposit_amount = percent > 0 ? fromCoins(divided(inCoins(total_with_tax, currency) * BigInt(percent), 10000n), currency) : null;` : ''}
  return { tax, total_with_tax, taxed_by_rate: taxed${object === 'erp_sales_order' ? ', deposit_amount' : ''} };
};
const rateOfNewLine = (party, item) => party?.tax_rate || item?.tax_rate || null;
`;

/**
 * For the hook of an order's line, last. It finds what `priceOnLine` leaves: `priced`, besides `line`, `before` and `item`, and the order is held. It writes the totals of the order, without tax too.
 *
 * - A new line gets the rate that `rateOfNewLine` says, unless one is entered. So does a line whose item a person changes without entering another rate with that: a form may send every field, so
 *   a rate that comes along unchanged is no new one. A rate that a person empties stays empty.
 * - While something of a line is billed, its rate stays (rule 31). That of a line from before can be chosen all the same, because what counts as billed of it was settled outside.
 */
export const taxOnOrderLine = (order: Order) => `${orderTax(order)}
      if (priced) {
        const { Order, order, others, amount, total } = priced;
        const fromBefore = order.total_with_tax == null;
        if (item) {
          const [now, was] = [line.tax_rate || null, before?.tax_rate || null];
          if (before && !fromBefore && now !== was && whole(before.billed_quantity ?? 0) > 0)
            throw { code: 'LINE_KEEPS_TAX_RATE', params: { document: order.${order.number}, line: String(line.line_number) } };
          if (before ? line.item !== before.item && now === was : !now)
            ctx.input.tax_rate = line.tax_rate = rateOfNewLine(await ctx.api.object('erp_${partyOf(order)}').findOne({ where: { id: order.${partyOf(order)} } }), item);
        }
        const totals = { total };
        if (!fromBefore) {
          const lines = others ?? [
            ...Object.entries(order.taxed_by_rate ?? {}).map(([tax_rate, amount]) => ({ tax_rate, amount })),
            ...(before?.amount == null ? [] : [{ tax_rate: before.tax_rate, amount: -before.amount }]),
          ];
          Object.assign(totals, await taxOfOrder(taxedByRate([...lines, { amount, tax_rate: line.tax_rate }], order.currency), total, order));
        }
        const text = (sums) => JSON.stringify(Object.entries(sums ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)));
        const same = (field) => (field === 'taxed_by_rate' ? text(totals[field]) === text(order[field])
          : (order[field] == null) === (totals[field] == null) && Number(order[field]) === Number(totals[field]));
        if (!Object.keys(totals).every(same)) await Order.update(totals, { multi: true, where: { id: order.id } });
      }
`;

/**
 * For the hook of an order, last.
 *
 * - **Payment terms** come from the customer or supplier on a new order, and when that changes. Terms that a person empties stay empty.
 * - When a draft gets another customer or supplier, every line takes a rate anew. The prices stay (rule 30).
 * - A draft that is saved takes the percentages of its rates as they are now, and another deposit its amount.
 */
export const taxOnOrder = (order: Order) => {
  const party = partyOf(order);
  return `${QUANTITIES}${DECIMALS_OF}${orderTax(order)}
      if (ctx.event === 'beforeInsert' || (ctx.event === 'beforeUpdate' && ctx.user && !ctx.session?.isSystem)) {
        const next = { ...before, ...ctx.input };
        const other = !before || next.${party} !== before.${party};
        const whose = other && next.${party} ? await ctx.api.object('erp_${party}').findOne({ where: { id: next.${party} } }) : null;
        // An empty text is what a form sends for nothing.
        if (whose && (!next.payment_terms || (before && next.payment_terms === before.payment_terms))) ctx.input.payment_terms = whose.payment_terms ?? null;
        let taxed = next.taxed_by_rate ?? {};
        if (before && whose) {
          const Line = ctx.api.object('${order.object}_line');
          const lines = await Line.find({ where: { ${order.field}: id }, fields: ['id', 'item', 'amount', 'tax_rate'], orderBy: [{ field: 'id', order: 'asc' }], limit: 5000 });
          const items = new Map();
          const wanted = whose.tax_rate ? [] : [...new Set(lines.map((line) => line.item))];
          for (let i = 0; i < wanted.length; i += 100)
            for (const item of await ctx.api.object('erp_item').find({ where: { id: { $in: wanted.slice(i, i + 100) } }, fields: ['id', 'tax_rate'], limit: 100 })) items.set(item.id, item);
          for (const line of lines) {
            const tax_rate = rateOfNewLine(whose, items.get(line.item));
            if (tax_rate !== (line.tax_rate || null)) await Line.update({ id: line.id, tax_rate });
            line.tax_rate = tax_rate;
          }
          taxed = taxedByRate(lines, next.currency);
        }
        // A new order that comes with its figures keeps them: those of the demo company are data.
        if (before ? before.total_with_tax != null : next.total_with_tax == null) Object.assign(ctx.input, await taxOfOrder(taxed, next.total ?? 0, next));
      }
`;
};

/**
 * For Confirm, after the order is read and checked and before anything is reserved. `order` and `confirmed` (`{ line, next }` for each line) are there. It refuses nothing. Tax and totals are
 * worked out anew, with the percentages as they are now. What it puts into `onOrder` is written to the order.
 */
export const taxAtConfirm = (order: Order) => `
  {
    if (order.total_with_tax == null) {
      const whose = (await byId('erp_${partyOf(order)}', [order.${partyOf(order)}])).get(order.${partyOf(order)});
      const bare = confirmed.filter(({ line }) => !line.tax_rate);
      const items = whose.tax_rate ? new Map() : await byId('erp_item', bare.map(({ line }) => line.item), ['tax_rate']);
      for (const { line, next } of bare) next.tax_rate = rateOfNewLine(whose, items.get(line.item));
      if (!order.payment_terms && whose.payment_terms) onOrder.payment_terms = whose.payment_terms;
    }
    const taxed = taxedByRate(confirmed.map(({ line, next }) => ({ amount: line.amount, tax_rate: next.tax_rate || line.tax_rate })), order.currency);
    Object.assign(onOrder, await taxOfOrder(taxed, totalOf(confirmed.map(({ line }) => line.amount), order.currency), order));
  }`;

export const TAX_ON_ORDERS = '';
