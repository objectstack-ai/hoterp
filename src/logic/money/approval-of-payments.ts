import type { Side } from '../../objects/money.js';
import { divided, fromCoins, inCoins } from '../amounts.js';
import type { Ctx, Row } from '../context.js';
import { dayText } from '../days.js';
import { whole } from '../quantities.js';
import { byId, inChunks, rowsById } from '../records.js';
import type { Finding } from '../refusals.js';
import { amountOnBill, inWords, sumOf, taxOf, type Taxed } from './amounts.js';
import { above, limitOf, linesOf, type Approved, type Asked } from './approval.js';
import { rowsNaming } from './goods-days.js';
import { paymentsHeld } from './supplier-hold.js';
import { lastConfirmed } from './to-bill.js';

/** What a payment needs an approval for: rule 95 of docs/stages/03/design.md. */
const ORDERED = [
  'purchase_order', 'line_number', 'quantity', 'unit_changed', 'reopened', 'price', 'discount', 'tax_rate', 'confirmed', 'confirmed_quantity', 'confirmed_price', 'confirmed_discount',
  'confirmed_tax_rate', 'ordered_quantity', 'delivered_quantity', 'returned_quantity', 'billed_quantity', 'open_quantity',
];
/**
 * What is left to pay in advance on these purchase orders, by their ids: of each line what is to bill and what is open, less what is billed and not here, of that no more than is open. It counts with its share of
 * the amount of the line as last confirmed, and not at a price for each: *ordered* is rounded in the base unit, so the shares alone make up the total of the order. With its tax, and less the deposits of the
 * order of which something is left. A line without a price, or that was never confirmed, leaves nothing.
 * A line that was confirmed before HotERP kept what was confirmed, and was reopened since, leaves nothing either until the next Confirm: it may say anything by now, and nobody knows what was confirmed.
 */
export const leftInAdvance = async (ctx: Ctx, orders: Row[]): Promise<Map<string, number>> => {
  const left = new Map<string, number>();
  // An order has 500 lines at most.
  for (const some of inChunks(orders, 10)) {
    const ids = some.map(({ id }) => id);
    const lines = (await rowsNaming(ctx, 'erp_purchase_order_line', 'purchase_order', ids, ORDERED)).map((line) => lastConfirmed(line));
    const rates = await byId(ctx, 'erp_tax_rate', lines.map(({ tax_rate }) => tax_rate), ['percentage']);
    const percentages = new Map([...rates].map(([id, { percentage }]) => [id, Number(percentage)]));
    const deposits = (await rowsNaming(ctx, 'erp_payable', 'order', ids, ['order', 'kind', 'open_amount'])).filter(({ kind }) => kind === 'deposit');
    for (const { id, currency } of some) {
      const amounts: Taxed[] = [];
      for (const line of lines) {
        if (line.purchase_order !== id || !whole(line.ordered_quantity ?? 0) || line.unit_changed || (line.reopened && line.confirmed_quantity == null)) continue;
        const of = (field: string) => whole(line[field] ?? 0);
        const [billed, net, open] = [of('billed_quantity'), of('delivered_quantity') - of('returned_quantity'), of('open_quantity')];
        const count = Math.max(0, net - billed) + open - Math.min(Math.max(0, billed - net), open);
        const amount = amountOnBill({ quantity: line.quantity, price: line.price, discount: line.discount }, currency);
        if (amount !== null) amounts.push({ amount: fromCoins(divided(inCoins(amount, currency) * BigInt(count), BigInt(whole(line.ordered_quantity))), currency), tax_rate: line.tax_rate });
      }
      const taxes = taxOf(amounts, percentages, currency).rows.map(({ tax }) => tax);
      const used = deposits.filter(({ order }) => order === id).map(({ open_amount }) => Number(open_amount)); // below zero
      left.set(id, Math.max(0, sumOf([...amounts.map(({ amount }) => amount), ...taxes, ...used], currency)));
    }
  }
  return left;
};

const PAYMENTS = {
  sales: { item: 'erp_receivable', open_item: 'receivable', takes_out: 'paid_back' },
  purchase: { item: 'erp_payable', open_item: 'payable', takes_out: 'paid' },
} as const satisfies Record<Side, unknown>;

/** For a payment with its lines as they are. At Post the orders are held by now. */
export const askedOfPayment = async (ctx: Ctx, side: Side, payment: Row, lines: Row[]): Promise<Asked> => {
  const { item, open_item, takes_out } = PAYMENTS[side];
  const { currency } = payment;
  const asked = { amount: Number(payment.amount ?? 0), in_advance: [] as NonNullable<Asked['in_advance']> };
  const limit = await limitOf(ctx, 'payments');
  if (payment.kind !== takes_out) return limit === null ? asked : { ...asked, why: [] };
  // Rule 95a: a hold asks whatever is in Settings. While the amount there is empty nobody asks about the rest, but the page and *Approve* show it all the same.
  const held = side === 'purchase' ? (await paymentsHeld(ctx, [payment.supplier])).get(payment.supplier) : undefined;
  const why: Finding[] = held ? [{ reason: 'on_hold', params: { supplier: held.name, why: held.why } }] : [];
  const only_held = limit === null;
  if (only_held && !held) return asked;
  const date = dayText(payment.payment_date);
  if (!only_held) why.push(...await above(ctx, limit, { amount: asked.amount, currency, date }, 'payment_above'));

  // What is open keeps its sign until it is settled, so the sign of its amount says whether a line pays it or uses it.
  const items = await rowsById(ctx, item, lines.map((line) => line[open_item]), ['amount']);
  const way = side === 'purchase' ? 1 : -1;
  let left_over = inCoins(asked.amount, currency);
  for (const line of lines) {
    const uses = !line.order && Number(items.get(line[open_item])?.amount ?? 0) * way < 0;
    left_over += (uses ? 1n : -1n) * inCoins(line.amount ?? 0, currency);
  }
  const over = left_over > 0n ? fromCoins(left_over, currency) : 0;

  if (side === 'purchase') {
    const orders = await rowsById(ctx, 'erp_purchase_order', lines.map((line) => line.order), ['order_number', 'currency']);
    const left = await leftInAdvance(ctx, [...orders.values()]);
    for (const line of lines) {
      if (!line.order || !left.has(line.order)) continue;
      const [order, rest, amount] = [orders.get(line.order)!.order_number, left.get(line.order)!, Number(line.amount ?? 0)];
      const more = Math.max(0, sumOf([amount, -rest], currency));
      asked.in_advance.push({ line, order, left: rest, above: more, approved: Number(line.approved_above_order ?? 0) });
      if (more && !only_held) why.push({ reason: 'in_advance', params: { line: String(line.line_number), order, left: inWords(rest, currency), amount: inWords(amount, currency), currency } });
    }
  }
  if (over && !only_held) why.push({ reason: 'left_over', params: { left_over: inWords(over, currency), currency } });
  return { ...asked, left_over: over, held, only_held, why };
};

const read = async (ctx: Ctx, side: Side, object: Approved['object'], document: Row) => {
  const lines = await linesOf(ctx, object, document.id);
  return { lines, asked: await askedOfPayment(ctx, side, document, lines) };
};
// Written out, because a spread or a call here would put this file into every script that imports from the one that posts.
export const APPROVED_CUSTOMER_PAYMENT: Approved = {
  object: 'erp_customer_payment', field: 'customer_payment', number: 'payment_number', asks: 'payments', read: (ctx, document) => read(ctx, 'sales', 'erp_customer_payment', document),
};
export const APPROVED_SUPPLIER_PAYMENT: Approved = {
  object: 'erp_supplier_payment', field: 'supplier_payment', number: 'payment_number', asks: 'payments', read: (ctx, document) => read(ctx, 'purchase', 'erp_supplier_payment', document),
};
