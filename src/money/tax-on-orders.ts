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
  /**
   * What the order says of its tax: *Tax*, *Total with Tax*, `taxed_by_rate`, and of a sales order the deposit (rule 61). With the percentages as they are now. The deposit is a part of what the
   * bills will come to, so it goes by the total of the last Confirm once there is one, and not by what was typed since.
   */
  taxOfOrder(taxed: Record<string, number>, total: number, order: Record<string, unknown>): Promise<Record<string, unknown>>;
  /** Rule 53: the rate of the customer or supplier, else that of the item, else none. An inactive rate too: that only keeps it from being chosen. */
  rateOfNewLine(party: Record<string, unknown> | null, item: Record<string, unknown> | undefined): string | null;
}

/** What the texts below have in common. It stands beside `PRICING`, in front of them all: in the hooks of the lines, in Confirm, in Copy, and in `DRAFT_ORDERS`. */
export const TAX_ON_ORDERS = `${AMOUNTS}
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
  const total_with_tax = sumOf([total, tax], currency);
  const values = { tax, total_with_tax, taxed_by_rate: taxed };
  // Only a sales order has the two.
  if (order.deposit_percent == null && order.deposit_amount == null) return values;
  const percent = Math.round(Number(order.deposit_percent ?? 0) * 100);
  return { ...values, deposit_amount: percent > 0 ? fromCoins(divided(inCoins(order.confirmed_total_with_tax ?? total_with_tax, currency) * BigInt(percent), 10000n), currency) : null };
};
const rateOfNewLine = (party, item) => party?.tax_rate || item?.tax_rate || null;
`;

/** What Copy takes over of the order itself, beside what stage 2 takes. A field is on the new order before `taxOnCopy` runs. */
export const COPIED_WITH_ORDER = {
  erp_sales_order: ['payment_terms', 'deposit_percent'],
  erp_purchase_order: ['payment_terms'],
} as const satisfies Record<Order['object'], readonly string[]>;

/**
 * For the hook of an order's line, after `priceOnLine`. It finds what `priceOnLine` leaves: `priced`, besides `line`, `before` and `item`, and the order is held. It writes the totals of the order, without tax too.
 *
 * - A new line gets the rate that `rateOfNewLine` says, unless one is entered. So does a line whose item a person changes without entering another rate with that: a form may send every field, so
 *   a rate that comes along unchanged is no new one. Otherwise a rate that a person empties stays empty.
 * - While something of a line is billed, its rate stays (rule 31). That of a line from before can be chosen all the same, because what counts as billed of it was settled outside. A rate that was
 *   entered before the bill can still be set back to the one of the last Confirm, which the bill has: with any other the order is not confirmed, see `taxAtConfirm`.
 */
export const taxOnOrderLine = (order: Order) => `
      if (priced) {
        const { Order, order, others, amount, total } = priced;
        const fromBefore = order.total_with_tax == null;
        if (item) {
          const [now, was] = [line.tax_rate || null, before?.tax_rate || null];
          const confirmed = before?.confirmed_quantity == null ? undefined : before.confirmed_tax_rate || null;
          if (before && !fromBefore && now !== was && now !== confirmed && whole(before.billed_quantity ?? 0) > 0)
            throw { code: 'LINE_KEEPS_TAX_RATE', params: { document: order.${order.number}, line: String(line.line_number) } };
          // Whoever has a rate that is inactive by now keeps it, or gets the confirmed one back. Nobody gets one anew, by hand or from a file.
          const chosen = now && now !== was && now !== confirmed ? await ctx.api.object('erp_tax_rate').findOne({ where: { id: now } }) : null;
          if (chosen && chosen.active === false) throw { code: 'TAX_RATE_INACTIVE', params: { tax_rate: chosen.name } };
          if ((!before || line.item !== before.item) && (!now || now === was))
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
 * - **Payment terms** come from the customer or supplier on a new order, and when that changes. A person may empty them: a bill then takes those of the customer or supplier.
 * - When a draft gets another customer or supplier, every line takes a rate anew. The prices stay (rule 30).
 * - A draft that is saved takes the percentages of its rates as they are now, and another deposit its amount.
 */
export const taxOnOrder = (order: Order) => {
  const party = partyOf(order);
  return `${QUANTITIES}${DECIMALS_OF}${TAX_ON_ORDERS}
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
          const anew = new Map();
          for (const line of lines) {
            const tax_rate = rateOfNewLine(whose, items.get(line.item));
            if (tax_rate !== (line.tax_rate || null)) anew.set(tax_rate, [...(anew.get(tax_rate) ?? []), line.id]);
            line.tax_rate = tax_rate;
          }
          // One statement for the lines that get the same rate: one by one, 500 take most of the 30 seconds. The second field lets them pass their hook by. ⛔ Its value is a new one each time:
          // if a line had it already, the hook would run in here, and the platform puts what a hook writes for one line of a statement, such as its unit, into all of them.
          const rate_found = Date.now() + ' ' + Math.random();
          for (const [tax_rate, ids] of anew)
            for (let i = 0; i < ids.length; i += 100) await Line.update({ tax_rate, rate_found }, { multi: true, where: { id: { $in: ids.slice(i, i + 100) } } });
          taxed = taxedByRate(lines, next.currency);
        }
        // A new order that comes with its figures keeps them: those of the demo company are data.
        if (before ? before.total_with_tax != null : next.total_with_tax == null) Object.assign(ctx.input, await taxOfOrder(taxed, next.total ?? 0, next));
      }
`;
};

/**
 * For Confirm, after the order is read and checked and before anything is reserved. `order` and `confirmed` (`{ line, next }` for each line) are there. Tax and totals are worked out anew, with the
 * percentages as they are now. What it puts into `onOrder` is written to the order.
 *
 * It refuses another rate on a line of which something is billed (rule 31), or one line would be billed at two rates: the hook of the line lets one pass that was entered before the bill. A line
 * from before has kept nothing, so it can get its first rate here.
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
    const other = confirmed.find(({ line }) => line.confirmed_quantity != null && whole(line.billed_quantity ?? 0) > 0 && (line.tax_rate || null) !== (line.confirmed_tax_rate || null));
    if (other) {
      const billedAt = other.line.confirmed_tax_rate && (await byId('erp_tax_rate', [other.line.confirmed_tax_rate], ['name'])).get(other.line.confirmed_tax_rate);
      throw { code: 'LINE_KEEPS_TAX_RATE', reason: billedAt ? 'confirm' : 'confirm_without', params: { document: order.${order.number}, line: String(other.line.line_number), ...(billedAt ? { tax_rate: billedAt.name } : {}) } };
    }
    const taxed = taxedByRate(confirmed.map(({ line, next }) => ({ amount: line.amount, tax_rate: next.tax_rate || line.tax_rate })), order.currency);
    Object.assign(onOrder, await taxOfOrder(taxed, totalOf(confirmed.map(({ line }) => line.amount), order.currency), { ...order, confirmed_total_with_tax: null }));${order.object === 'erp_sales_order' ? `
    onOrder.confirmed_total_with_tax = onOrder.total_with_tax;` : ''}
  }`;

/**
 * For Copy, before the new lines are saved. A line without a rate has none for a reason, and so has its copy. Only a line of an order from before orders had tax, and one whose rate is inactive by
 * now, gets the rate of a new line. The tax is worked out with the percentages of today. An order without terms has those of the customer or supplier (rule 54), and the hook gives them to its copy.
 */
export const taxOnCopy = (order: Order) => {
  const party = partyOf(order);
  return `
  const fromBefore = original.total_with_tax == null;
  const whose = (await byId('erp_${party}', [original.${party}])).get(original.${party});
  const rates = await byId('erp_tax_rate', lines.map((line) => line.tax_rate).filter(Boolean));
  for (const [i, line] of copies.entries()) {
    const { tax_rate } = lines[i];
    line.tax_rate = (tax_rate ? rates.get(tax_rate).active === false : fromBefore) ? rateOfNewLine(whose, items.get(line.item)) : tax_rate || null;
  }
  Object.assign(onOrder, await taxOfOrder(taxedByRate(copies, made.currency), total, made));`;
};

/** For the purchase orders that are made from requests and reorder levels (`DRAFT_ORDERS`), before the lines are saved. The hook of the order gives it its terms. */
export const TAX_ON_MADE_ORDERS = `
      const items = new Map();
      for (const some of inChunks([...new Set(priced.map((line) => line.item))], 100))
        for (const item of await ctx.api.object('erp_item').find({ where: { id: { $in: some } }, fields: ['id', 'tax_rate'], limit: 100 })) items.set(item.id, item);
      for (const line of priced) line.tax_rate = rateOfNewLine(suppliers.get(supplier), items.get(line.item));
      Object.assign(onOrder, await taxOfOrder(taxedByRate(priced, order.currency), total, order));`;
