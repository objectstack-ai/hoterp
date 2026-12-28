import type { AppRecord } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import { rowsOf, type Ctx, type Row } from '../context.js';
import { BLANKET_PURCHASE_ORDER, BLANKET_SALES_ORDER } from '../drafts.js';
import { takeDocument } from '../goods/orders.js';
import { orderLineQuantity } from '../orders/line-quantity.js';
import { totalOf } from '../orders/pricing.js';
import { searchTextOf } from '../orders/search-text.js';
import { pressedBy } from '../pressed.js';
import { fromWhole, inDecimals, whole } from '../quantities.js';
import { byId, rowsById } from '../records.js';
import { refuseAll } from '../refusals.js';
import { unitsOf } from '../requests/requests.js';
import { partyOf, type BlanketSide } from './blanket-as-saved.js';

/**
 * *Confirm*, *Reopen*, *Close* and *Cancel* of a blanket order: rules 321 and 322 of docs/stages/07/design.md. Each changes the status first and takes no order (*Order of writes* there). An order that
 * takes something meanwhile has taken the blanket order before, so one waits for the other.
 *
 * Whatever changes the status writes it on the lines too, and *left*, by which an order line finds them.
 */
type Status = 'draft' | 'confirmed' | 'closed' | 'cancelled';
type Button<O extends BlanketSide['object']> = ActionContext<O, unknown>;
type AnyButton = Button<'erp_blanket_sales_order'> | Button<'erp_blanket_purchase_order'>;
export type Blanket = Row & { order_number: string; status: Status; currency: string; first_confirmed_at?: string | null; valid_from: string; valid_through: string };
export type BlanketLine = Row & {
  line_number: number; item: string; quantity: number; unit: string; base_unit: string; base_units_per_unit: number | null; confirmed?: boolean | null;
  price: number | null; amount: number | null; agreed_quantity: number; taken_quantity: number; left_quantity: number;
};
/** Who may press them: whoever keeps the orders of that side. */
export const KEEPS = { erp_blanket_sales_order: 'erp_keep_sales_orders', erp_blanket_purchase_order: 'erp_keep_purchase_orders' } as const;

const STATES = { draft: 'BLANKET_IS_DRAFT', confirmed: 'BLANKET_ALREADY_CONFIRMED', closed: 'BLANKET_IS_CLOSED', cancelled: 'BLANKET_IS_CANCELLED' } as const;
const refuseState = ({ order_number: document, status }: Pick<Blanket, 'order_number' | 'status'>, reason?: string): never => {
  throw { code: STATES[status], ...(status === 'draft' && reason ? { reason } : {}), params: { document } };
};

/** Changes the status from the first of these that it has, or refuses with the state it is in. Answers the blanket order as it is then. */
const take = async (ctx: AnyButton, side: BlanketSide, from: Status[], to: Status, reason?: string): Promise<Blanket> => {
  const id = ctx.recordId;
  let was: Status | undefined;
  for (const status of from) if (!was && (await takeDocument(ctx, side.object, id, status, to))) was = status;
  const blanket = (await rowsOf(ctx, side.object).findOne({ where: { id } })) as Blanket | null;
  if (!blanket) throw { code: 'DOCUMENT_NOT_FOUND' };
  if (!was) return refuseState(blanket, reason);
  return blanket;
};
const press = <Answer>(ctx: AnyButton, side: BlanketSide, work: () => Promise<Answer>) => {
  pressedBy(ctx, KEEPS[side.object]);
  return ctx.api.transaction(work, { require: true });
};
/** Nothing is left to take while it is not confirmed. Lines that say so already are left out: the hook for what a person writes would run for them. */
const endLines = (ctx: Ctx, side: BlanketSide, id: string, status: Status) =>
  rowsOf(ctx, `${side.object}_line`).update({ document_status: status, left_quantity: 0 }, { multi: true, where: { [side.field]: id, document_status: { $ne: status } } });

/** The most lines that a blanket order has, as an order. */
const MOST = 500;

/** Rule 321, by what is there after the status has changed: a change that was saved before that is seen here, and a later one is refused by the hooks. */
const linesToConfirm = async (ctx: Ctx, side: BlanketSide, blanket: Blanket) => {
  const { order_number: document, id } = blanket;
  const kind = partyOf(side);
  if (!blanket.first_confirmed_at) {
    const party = (await rowsById(ctx, `erp_${kind}`, [blanket[kind]])).get(blanket[kind])!;
    if (party.active === false) throw { code: 'PARTY_INACTIVE', params: { party: party.name, document } };
  }
  const where = { [side.field]: id };
  const lines = (await rowsOf(ctx, `${side.object}_line`).find({ where, orderBy: [{ field: 'line_number', order: 'asc' }], limit: MOST + 1 })) as BlanketLine[];
  if (!lines.length) throw { code: 'BLANKET_WITHOUT_LINES', params: { document } };
  if (lines.length > MOST) throw { code: 'BLANKET_TOO_LONG', params: { document, lines: String(await rowsOf(ctx, `${side.object}_line`).count({ where })) } };
  const items = await byId(ctx, 'erp_item', lines.map((line) => line.item));
  const units = await unitsOf(ctx, lines.filter((line) => line.unit !== line.base_unit).map((line) => line.item));
  const above = new Map<string, BlanketLine>();
  const confirmed = lines.map((line) => {
    const item = items.get(line.item)!;
    const params = { line: String(line.line_number), item: item.code };
    if (whole(line.quantity) > 0) {
      const other = above.get(line.item);
      if (other) throw { code: 'BLANKET_ITEM_TWICE', params: { document, item: item.code, line: String(other.line_number), other_line: params.line } };
      above.set(line.item, line);
    }
    if (!line.confirmed && item.active === false) throw { code: 'ORDERED_ITEM_INACTIVE', params };
    if (line.base_unit !== item.base_unit) throw { code: 'BASE_UNIT_CHANGED', params };
    const { refusal, base_units_per_unit, base_quantity } = orderLineQuantity(line, item, units.get(line.item + '|' + line.unit));
    if (refusal) throw refusal;
    const [agreed, taken] = [whole(base_quantity), whole(line.taken_quantity)];
    // A line that is not lowered is confirmed also when more is taken than agreed (rule 322).
    if (agreed < whole(line.agreed_quantity) && agreed < taken)
      throw { code: 'LESS_THAN_TAKEN', params: { ...params, quantity: inDecimals(agreed, Number(item.decimals)), taken: inDecimals(taken, Number(item.decimals)) } };
    return { line, item, values: { base_units_per_unit, base_quantity, agreed_quantity: base_quantity, left_quantity: fromWhole(Math.max(0, agreed - taken)) } };
  });
  if (!above.size) throw { code: 'BLANKET_WITHOUT_LINES', reason: 'zero', params: { document } };
  const unpriced = confirmed.filter(({ line }) => line.price == null);
  if (unpriced.length)
    refuseAll('PRICE_MISSING', unpriced.map(({ line, item }) => ({ reason: 'line', params: { line: String(line.line_number), item: item.code } })), { document }, 'only');
  return confirmed;
};

const confirm = (ctx: AnyButton, side: BlanketSide) => press(ctx, side, async () => {
  const blanket = await take(ctx, side, ['draft'], 'confirmed');
  const kind = partyOf(side);
  const { id, currency, valid_from, valid_through } = blanket;
  const confirmed = await linesToConfirm(ctx, side, blanket);
  for (const { line, item, values } of confirmed)
    await rowsOf(ctx, `${side.object}_line`).update({
      id: line.id, ...values, [kind]: blanket[kind], currency, valid_from, valid_through, document_status: 'confirmed', confirmed: true, search_text: searchTextOf(blanket.order_number, item),
    });
  await rowsOf(ctx, side.object).update({
    id, revision: (blanket.revision || 0) + 1, first_confirmed_at: blanket.first_confirmed_at || new Date().toISOString(), total: totalOf(confirmed.map(({ line }) => line.amount), currency),
  });
});

const reopen = (ctx: AnyButton, side: BlanketSide) => press(ctx, side, async () => {
  const { id } = await take(ctx, side, ['confirmed', 'closed'], 'draft', 'reopen');
  await endLines(ctx, side, id, 'draft');
});

const close = (ctx: AnyButton, side: BlanketSide) => press(ctx, side, async () => {
  const blanket = await take(ctx, side, ['confirmed', 'draft'], 'closed');
  if (!blanket.first_confirmed_at) refuseState({ ...blanket, status: 'draft' }, 'close');
  await endLines(ctx, side, blanket.id, 'closed');
});

const cancel = (ctx: AnyButton, side: BlanketSide) => press(ctx, side, async () => {
  const { id, order_number: document } = await take(ctx, side, ['confirmed', 'draft'], 'cancelled');
  const [taken] = await rowsOf(ctx, `${side.object}_line`).find({ where: { [side.field]: id, taken_quantity: { $gt: 0 } }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 1 });
  if (taken) {
    const { code: item, decimals } = (await byId(ctx, 'erp_item', [taken.item])).get(taken.item) as AppRecord<'erp_item'>;
    throw { code: 'BLANKET_HAS_TAKEN', params: { document, line: String(taken.line_number), item, taken: inDecimals(whole(taken.taken_quantity), Number(decimals)) } };
  }
  await endLines(ctx, side, id, 'cancelled');
});

type Sales = Button<'erp_blanket_sales_order'>;
type Purchase = Button<'erp_blanket_purchase_order'>;
export const confirmBlanketSalesOrder = (_input: unknown, ctx: Sales) => confirm(ctx, BLANKET_SALES_ORDER);
export const confirmBlanketPurchaseOrder = (_input: unknown, ctx: Purchase) => confirm(ctx, BLANKET_PURCHASE_ORDER);
export const reopenBlanketSalesOrder = (_input: unknown, ctx: Sales) => reopen(ctx, BLANKET_SALES_ORDER);
export const reopenBlanketPurchaseOrder = (_input: unknown, ctx: Purchase) => reopen(ctx, BLANKET_PURCHASE_ORDER);
export const closeBlanketSalesOrder = (_input: unknown, ctx: Sales) => close(ctx, BLANKET_SALES_ORDER);
export const closeBlanketPurchaseOrder = (_input: unknown, ctx: Purchase) => close(ctx, BLANKET_PURCHASE_ORDER);
export const cancelBlanketSalesOrder = (_input: unknown, ctx: Sales) => cancel(ctx, BLANKET_SALES_ORDER);
export const cancelBlanketPurchaseOrder = (_input: unknown, ctx: Purchase) => cancel(ctx, BLANKET_PURCHASE_ORDER);
