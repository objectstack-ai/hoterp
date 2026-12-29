import { rowsOf, type Ctx, type Row } from '../context.js';
import { companyCurrency, organizationOf, rateOn } from '../exchange-rates.js';
import type { AnyOrder } from '../goods/orders.js';
import { keepTaxed, taxedByRate, taxOfOrder, type OnOrder } from '../money/tax-on-orders.js';
import type { Confirmed } from '../orders/confirm-order.js';
import { takeOwn, type OrderSide } from '../orders/order-buttons.js';
import { amountOf, totalOf } from '../orders/pricing.js';
import { whole } from '../quantities.js';
import { approvalAtPress, refuseWaitingAtPress, takeAsShown, type Press, type Shown, type WentOn } from './approve.js';
import { confirmedLines, coversOrder, versionOfOrder, type Line, type OrderVersion, type Version } from './versions.js';

type PricedLine = Parameters<typeof amountOf>[0];
/** *Confirm* asks for an approval as its last check: rules 342, 346 and 347 of docs/stages/07/design.md. */
export const takeToConfirm = (ctx: Ctx, press: Press, of: OrderSide, id: string) =>
  takeOwn(ctx, of.object, id, [['draft', 'confirmed']], undefined, (order) => refuseWaitingAtPress(ctx, press, of, order),
    () => takeAsShown(press, async (where) => (await rowsOf(ctx, of.object).update({ status: 'confirmed' }, { multi: true, where: { id, status: 'draft', ...where } })) === 1));
/** What the window of Confirm has named: src/posting/approvals.ts. */
export const shownOfOrder = (input: { total_with_tax?: unknown; updated_at?: unknown } = {}): Shown => ({ field: 'total_with_tax', value: input.total_with_tax, last_changed: input.updated_at });

/** What of an order is asked about. Reservations and what was received or billed can change while somebody decides. */
const LINE = ['line_number', 'item', 'quantity', 'unit', 'price', 'discount', 'tax_rate'] as const;
const asText = (party: string, order: Row, lines: Line[]) => JSON.stringify([order[party], order.currency, lines.map((line) => LINE.map((field) => line[field] ?? null))]);

export const approvalOfOrder = async (
  ctx: Ctx, press: Press, of: OrderSide, { order, confirmed, onOrder, today, alsoOrdered }: { order: AnyOrder; confirmed: Confirmed[]; onOrder: OnOrder; today: string; alsoOrdered?: () => Promise<string | null> },
): Promise<WentOn> => {
  const [kind, party] = of.object === 'erp_purchase_order' ? (['purchase_order', 'supplier'] as const) : (['sales_order', 'customer'] as const);
  const total = onOrder.total_with_tax as number;
  const head = { party: order[party], currency: order.currency };
  const version = (lines: Line[], total_with_tax: unknown) => versionOfOrder({ ...head, ...(kind === 'purchase_order' ? { total_with_tax } : {}) }, lines);
  const now = version(confirmed.map(({ line, next }) => ({ ...line, ...next })), total);
  return approvalAtPress(ctx, press, {
    kind, of, document: order, version: now,
    covers: (before: Version) => coversOrder(kind, before as OrderVersion, now),
    wentOnBefore: async () => {
      if (!order.first_confirmed_at) return undefined;
      const lines = confirmedLines(confirmed.map(({ line }) => line));
      const priced = lines.map((line) => ({ ...line, amount: line.price == null ? null : amountOf(line as PricedLine, order.currency) }));
      const { total_with_tax } = await taxOfOrder(ctx, taxedByRate(priced, order.currency), totalOf(priced.map(({ amount }) => amount), order.currency), { currency: order.currency });
      return version(lines, total_with_tax);
    },
    amount: confirmed.some(({ line }) => line.price == null && whole(line.quantity) > 0) ? null : { total, currency: order.currency, day: today },
    // Rule 343: Confirm of a purchase order keeps its exchange rate, and is refused without one (src/logic/costs/order-costs.ts).
    lastCheck: async () => {
      if (kind !== 'purchase_order' || !order.currency) return;
      const company = await companyCurrency(ctx, organizationOf(ctx));
      if (company && company !== order.currency && (await rateOn(ctx, order.currency, today, organizationOf(ctx))) == null) throw { code: 'EXCHANGE_RATE_MISSING', params: { currency: order.currency, date: today } };
    },
    shows: { value: total, keep: (last_changed) => keepTaxed(ctx, of, { order, confirmed, onOrder, last_changed }) },
    ...(alsoOrdered && { tell: async () => ({ asked_although: await alsoOrdered() }) }),
    as_read: asText(party, order, confirmed.map(({ line }) => line)),
    read: async () => {
      const lines = await rowsOf(ctx, `${of.object}_line`).find({ where: { [of.field]: order.id }, fields: ['id', ...LINE], orderBy: [{ field: 'line_number', order: 'asc' }], limit: 501 });
      return asText(party, (await rowsOf(ctx, of.object).findOne({ where: { id: order.id } }))!, lines);
    },
  });
};
