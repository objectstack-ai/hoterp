import type { AppRecord } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import { withApproval, type Press, type Shown } from '../approvals/approve.js';
import { approvalOfOrder, shownOfOrder, takeToConfirm } from '../approvals/orders.js';
import { takeAtConfirm } from '../blanket/at-confirm.js';
import { callerMay, rowsOf, type Ctx, type Row } from '../context.js';
import { dayText } from '../days.js';
import { PURCHASE_ORDER, SALES_ORDER } from '../drafts.js';
import { billedOf, openOn, progressOf, type AnyOrder, type OrderLine } from '../goods/orders.js';
import { forOutside, refuseOutsideLine, takeOutside, worksToDo, writeOnOrder, type TakenOutside } from '../outside/ordering.js';
import { mayPressOn, tickedOf, type Ticked } from '../pressed.js';
import { inWords } from '../money/amounts.js';
import { lateOf } from '../money/late.js';
import { MAY_ASK } from '../money/open-items.js';
import { creditAtConfirm } from '../money/credit-limit.js';
import { depositAtConfirm } from '../money/deposit-first.js';
import { refuseBelowBilled } from '../money/supplier-bills.js';
import { taxAtConfirm, type OnOrder } from '../money/tax-on-orders.js';
import { toBillOn } from '../money/to-bill.js';
import { fromWhole, inDecimals, mostFor, whole } from '../quantities.js';
import { byId, inChunks, rowsById } from '../records.js';
import { refuseAll } from '../refusals.js';
import { MOST_NAMED, namedOrders, orderedTwice } from '../requests/ordered-twice.js';
import { refuseRequest, requestedBy, writeRequested, type TakenRequests } from '../requests/requests.js';
import { createMissingBalances, lockStock, refuseFuture } from '../stock/posting.js';
import { dayOfLine, daysAhead, placesOf, shareFree, waitsFor, waitsForDay } from '../stock/reserving.js';
import { addressLines } from './addresses.js';
import { orderLineQuantity } from './line-quantity.js';
import { pressedOn, type OrderButton, type OrderSide } from './order-buttons.js';
import { totalOf } from './pricing.js';
import { searchTextOf } from './search-text.js';
import { supplierCodes } from './supplier-codes.js';

/**
 * *Confirm*: rules 26, 29 and 31, and for a sales order rule 41. Whatever it refuses, it refuses by what it reads after the status has changed, as Post does:
 * a header or a line changed before that is seen here, and one changed later is refused by the hooks.
 *
 * Each line is written once, with all its quantities, and only when one of them changes. What the new quantities give back of the reservations is
 * worked out for all lines before any line reserves anew (rule 31).
 */
type Item = AppRecord<'erp_item'>;
type Warehouse = Pick<AppRecord<'erp_warehouse'>, 'code' | 'active' | 'name' | 'address'>;
/** A line of the order as it is, and what Confirm writes on it. */
export interface Confirmed {
  line: Line;
  next: Row & Pick<OrderLine, 'ordered_quantity' | 'open_quantity'>;
}
type Line = OrderLine & { quantity: number; unit: string; confirmed?: boolean | null; amount: number | null };
type Params = { line: string; item: string };

/** What the two kinds of order differ in. */
interface Side {
  of: OrderSide;
  party: 'customer' | 'supplier';
  /** The dates of a line, each with the reason of BEFORE_ORDER_DATE. */
  dates: Record<string, string | undefined>;
  /** The reason of LESS_THAN_DELIVERED. */
  less?: string;
  warehouse: (keyof Warehouse)[];
  /** Whether a line of a service has a warehouse all the same. */
  mayHaveWarehouse?(line: Line): boolean;
  /** Reads what else it needs for these lines. Answers what else is asked of a line, what is asked once it is known what will be open on it, and what else is written on it. */
  more(ctx: Ctx, order: AnyOrder, lines: Line[]): Promise<{
    check?(line: Line, item: Item, params: Params): Promise<void>;
    checkOpen?(line: Line, item: Item, open_quantity: number): Promise<void>;
    next(line: Line, open_quantity: number): Record<string, unknown>;
  }>;
}

/** Reads the order and checks all of rule 29. Answers its lines as Confirm leaves them, before any of them reserves. */
const read = async (ctx: Ctx, id: string, side: Side) => {
  const { party, dates, less } = side;
  const { object, field } = side.of;
  const Lines = rowsOf(ctx, `${object}_line`);
  const order = (await rowsOf(ctx, object).findOne({ where: { id } })) as AnyOrder | null;
  if (!order) throw { code: 'DOCUMENT_NOT_FOUND' };
  const document = order.order_number;
  const [today, order_date] = [dayText(order.today), dayText(order.order_date)];
  refuseFuture(order_date, today);
  if (!order.first_confirmed_at) {
    const { active, name } = (await rowsById(ctx, `erp_${party}`, [order[party]])).get(order[party])!;
    if (active === false) throw { code: 'PARTY_INACTIVE', params: { party: name, document } };
  }
  const where = { [field]: id };
  const lines = (await Lines.find({ where, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 501 })) as Line[];
  if (!lines.length) throw { code: 'ORDER_WITHOUT_LINES', params: { document } };
  if (lines.length > 500) throw { code: 'ORDER_TOO_LONG', params: { document, lines: String(await Lines.count({ where })) } };
  if (!lines.some((line) => whole(line.quantity) > 0)) throw { code: 'ORDER_WITHOUT_LINES', reason: 'zero', params: { document } };

  const items = await byId(ctx, 'erp_item', lines.map((line) => line.item));
  const warehouses = await byId(ctx, 'erp_warehouse', lines.map((line) => line.warehouse), side.warehouse);
  const units = new Map<string, AppRecord<'erp_item_unit'>>();
  for (const some of inChunks([...new Set(lines.filter((line) => line.unit !== line.base_unit).map((line) => line.item))], 100))
    for (const unit of await ctx.api.object('erp_item_unit').find({ where: { item: { $in: some } }, limit: 5000 })) units.set(unit.item + '|' + unit.unit, unit);
  const more = await side.more(ctx, order, lines);
  const confirmed: Confirmed[] = [];
  for (const line of lines) {
    const item = items.get(line.item)!;
    const warehouse = warehouses.get(line.warehouse!);
    const params = { line: String(line.line_number), item: item.code };
    if (!line.confirmed && item.active === false) throw { code: 'ORDERED_ITEM_INACTIVE', params };
    if (item.kind === 'service' && line.warehouse && !side.mayHaveWarehouse?.(line)) throw { code: 'SERVICE_HAS_WAREHOUSE', params };
    if (item.kind !== 'service' && !line.warehouse) throw { code: 'LINE_WAREHOUSE_MISSING', params };
    if (!line.confirmed && warehouse && warehouse.active === false) throw { code: 'LINE_WAREHOUSE_INACTIVE', params: { ...params, warehouse: warehouse.code } };
    for (const [date, reason] of Object.entries(dates))
      if (line[date] && dayText(line[date]) < order_date)
        throw { code: 'BEFORE_ORDER_DATE', ...(reason ? { reason } : {}), params: { ...params, date: dayText(line[date]), order_date } };
    await more.check?.(line, item, params);
    if (line.base_unit !== item.base_unit) throw { code: 'BASE_UNIT_CHANGED', params };
    const { refusal, base_units_per_unit, base_quantity } = orderLineQuantity(line, item, units.get(line.item + '|' + line.unit));
    if (refusal) throw refusal;
    const ordered_quantity = base_quantity;
    // Rule 31. What a percentage that was lowered since makes too much is left alone, as rule 35 has it, unless the line asks for less.
    const gone = whole(line.delivered_quantity) - whole(line.to_replace_quantity);
    const above = side.of.object === 'erp_purchase_order' ? item.may_exceed_percent : item.may_be_delivered_above_percent;
    if (whole(ordered_quantity) < whole(line.ordered_quantity) && gone > mostFor(whole(ordered_quantity), above, item)) {
      const inWords = (count: number) => inDecimals(count, Number(item.decimals));
      throw { code: 'LESS_THAN_DELIVERED', ...(less ? { reason: less } : {}), params: { ...params, quantity: inWords(whole(ordered_quantity)), delivered: inWords(gone) } };
    }
    if (side.of.object === 'erp_purchase_order') refuseBelowBilled(line, ordered_quantity, item, params);
    const open_quantity = fromWhole(openOn({ ...line, ordered_quantity }, { status: 'confirmed' }));
    await more.checkOpen?.(line, item, open_quantity);
    const quantities = { base_units_per_unit, base_quantity, ordered_quantity, open_quantity };
    const next = {
      [party]: order[party], ...quantities, confirmed: true, unit_changed: false, ...toBillOn({ ...line, ...quantities }),
      ...more.next(line, open_quantity), search_text: searchTextOf(document, item), reopened: false,
    } as unknown as Confirmed['next'];
    confirmed.push({ line, next });
  }
  return { order, document, today, confirmed, items, warehouses };
};

/** The lines that Confirm changes, and then the order. */
const writeLines = async (ctx: Ctx, { of: { object } }: Side, confirmed: Confirmed[]) => {
  // A line of which nothing changes is not written: that takes about 10 ms, and 500 of them wait for it.
  for (const { line, next } of confirmed) {
    // Bills go by this, also when the order is reopened, changed and closed without another Confirm.
    const { quantity, unit, price, discount, tax_rate } = { ...line, ...next };
    const number = (value: unknown) => (value == null ? null : Number(value));
    Object.assign(next, { confirmed_quantity: Number(quantity), confirmed_unit: unit, confirmed_price: number(price), confirmed_discount: Number(discount ?? 0), confirmed_tax_rate: tax_rate || null });
    if (Object.entries(next).some(([field, value]) => (typeof value === 'number' ? line[field] == null || whole(line[field]) !== whole(value) : (line[field] || false) !== (value || false))))
      await rowsOf(ctx, `${object}_line`).update({ ...next, id: line.id });
  }
};
const writeOrder = (ctx: Ctx, { of: { object } }: Side, order: AnyOrder, confirmed: Confirmed[], also: Record<string, unknown> = {}) =>
  rowsOf(ctx, object).update({
    id: order.id, revision: (order.revision || 0) + 1, first_confirmed_at: order.first_confirmed_at || new Date().toISOString(),
    delivered: progressOf(confirmed.map(({ line, next }) => ({ ...line, ...next }))), billed: billedOf(confirmed.map(({ line, next }) => ({ ...line, ...next }))),
    total: totalOf(confirmed.map(({ line }) => line.amount), order.currency), ...also,
  });

const SALES: Side = {
  of: SALES_ORDER,
  party: 'customer',
  dates: { wanted_on: 'wanted', promised_on: 'promised' },
  warehouse: ['code', 'active'],
  more: async () => ({ next: ({ reserved_quantity }, open_quantity) => ({ reserved_quantity: Math.min(reserved_quantity!, open_quantity) }) }),
};
const readSales = async (ctx: Ctx, id: string) => {
  const found = await read(ctx, id, SALES);
  const unpriced = found.confirmed.filter(({ line }) => line.price == null);
  if (unpriced.length)
    refuseAll('PRICE_MISSING', unpriced.map(({ line }) => ({ reason: 'line', params: { line: String(line.line_number), item: found.items.get(line.item)!.code } })), { document: found.document }, 'only');
  return found;
};
const asConfirmed = ({ line, next }: Confirmed) => ({ ...line, ...next, id: line.id });
/** Before the transaction: the rows for its stock. */
const makeRoom = async (ctx: Ctx, { id, status, reserve_stock }: { id: string; status: string | null; reserve_stock: string | null }) => {
  if (status !== 'draft' || reserve_stock !== 'when_confirmed') return;
  // An order that is refused gets no rows for its stock, or its items could not be deleted any more.
  const draft = await readSales(ctx, id).catch((refusal: { code?: string } | null) => { if (refusal && refusal.code) return null; throw refusal; });
  if (draft) await createMissingBalances(ctx, [], placesOf(draft.confirmed.map(asConfirmed)));
};
/** The answer to an approver who approved the order by pressing: for how much. */
const approvedFor = ({ order, onOrder }: { order: AnyOrder; onOrder: OnOrder }) => ({ total: `${inWords(onOrder.total_with_tax as number, order.currency)} ${order.currency ?? ''}`.trim() });

const confirmSales = (ctx: Ctx, id: string, shown: Shown) => withApproval(ctx, SALES_ORDER, id, shown, (press: Press) => ctx.api.transaction(async () => {
  await takeToConfirm(ctx, press, SALES_ORDER, id);
  const { order, today, confirmed, items } = await readSales(ctx, id);
  const blankets = await takeAtConfirm(ctx, 'erp_sales_order', order, confirmed, items);
  // What the functions of ../money/ write to the order as well.
  const onOrder: OnOrder = {};
  await taxAtConfirm(ctx, SALES_ORDER, { order, confirmed, onOrder });
  await creditAtConfirm(ctx, { order, confirmed, onOrder });
  Object.assign(onOrder, await approvalOfOrder(ctx, press, SALES_ORDER, { order, confirmed, onOrder, today }));
  depositAtConfirm({ order, onOrder });
  // Rule 266: a line that waits for its day keeps what it has and takes nothing more.
  const ahead = await daysAhead(ctx);
  const later: ReturnType<typeof asConfirmed>[] = [];
  if (order.reserve_stock === 'when_confirmed') {
    const lines: typeof later = [];
    for (const line of confirmed.map(asConfirmed)) (waitsFor(line) && waitsForDay(dayOfLine(line), today, ahead) ? later : lines).push(line);
    const given = confirmed.map(({ line, next }) => (
      { item: line.item, warehouse: line.warehouse!, quantity: whole(line.reserved_quantity) - whole(next.reserved_quantity) }));
    await lockStock(ctx, placesOf(lines), today);
    const nexts = new Map(confirmed.map(({ line, next }) => [line.id, next]));
    for (const { line, reserved } of await shareFree(ctx, lines, today, given)) nexts.get(line.id)!.reserved_quantity = fromWhole(reserved);
  }
  await writeLines(ctx, SALES, confirmed);
  await blankets.write();
  await writeOrder(ctx, SALES, order, confirmed, { ...onOrder, reserve_days_ahead: ahead });
  const approved = press.approvedByPressing ? approvedFor({ order, onOrder }) : undefined;
  if (later.length) return { outcome: approved ? 'approved_later' : 'later', ...approved, lines: [...later.slice(0, 10).map((line) => String(line.line_number)), ...(later.length > 10 ? ['…'] : [])].join(', '), days: String(ahead) };
  if (approved) return { outcome: 'approved', ...approved };
}, { require: true }));

/** Rules 29 and 126: a line that is for a sales order line, or for a material of a work order, has its item. */
const refuseOtherItem = async (ctx: Ctx, params: Params, item: Item, named?: Row) => {
  if (!named) throw { code: 'ORDER_LINE_GONE', reason: 'link', params: { line: params.line } };
  if (named.item === item.id) return;
  const of = named.sales_order ? 'sales_order' : 'work_order';
  const order = (await rowsById(ctx, 'erp_' + of, [named[of]])).get(named[of])!;
  const other = (await byId(ctx, 'erp_item', [named.item])).get(named.item)!;
  throw { code: 'FOR_ANOTHER_ITEM', params: { ...params, order: order.order_number, order_line: String(named.line_number), other_item: other.code } };
};
const purchase = (requested: TakenRequests, outside: TakenOutside): Side => ({
  of: PURCHASE_ORDER,
  party: 'supplier',
  dates: { expected_on: undefined },
  less: 'received',
  warehouse: ['code', 'active', 'name', 'address'],
  mayHaveWarehouse: forOutside,
  more: async (ctx, order, lines) => {
    const named = new Map([
      ...(await rowsById(ctx, 'erp_sales_order_line', lines.map((line) => line.sales_order_line))), ...(await rowsById(ctx, 'erp_work_order_material', lines.map((line) => line.work_order_material))),
    ]);
    const codes = await supplierCodes(ctx, order.supplier, lines.map((line) => line.item));
    const works = await worksToDo(ctx, lines, outside);
    return {
      check: async (line, item, params) => {
        const isFor = line.sales_order_line || line.work_order_material;
        if (isFor) await refuseOtherItem(ctx, params, item, named.get(isFor));
        // Without the request line that somebody has just deleted: the platform empties the link.
        const asked = requested.lines.get(line.purchase_request_line);
        if (!asked) return;
        const request = requested.requests.get(asked.purchase_request)!;
        if (!line.confirmed) refuseRequest({ line: params.line }, request);
        if (asked.item === item.id) return;
        const other = (await byId(ctx, 'erp_item', [asked.item])).get(asked.item!);
        throw { code: 'ANOTHER_ITEM_REQUESTED', params: { ...params, request: request.request_number, request_line: String(asked.line_number), other_item: other ? other.code : '-' } };
      },
      checkOpen: (line, item, open_quantity) => refuseOutsideLine(ctx, { order, line, item, open: whole(open_quantity) }, outside),
      next: (line) => ({ supplier_code: codes.get(line.item) ?? null, work_to_do: works.get(line.id) ?? null, asks_request_anew: false }),
    };
  },
});
const confirmPurchase = (ctx: Ctx, id: string, shown: Shown, anyway = false) => withApproval(ctx, PURCHASE_ORDER, id, shown, (press: Press) => ctx.api.transaction(async () => {
  await takeToConfirm(ctx, press, PURCHASE_ORDER, id);
  const requested = await requestedBy(ctx, id);
  const outside = await takeOutside(ctx, [id]);
  const side = purchase(requested, outside);
  const { order, today, confirmed, warehouses, items } = await read(ctx, id, side);
  const blankets = await takeAtConfirm(ctx, 'erp_purchase_order', order, confirmed, items);
  const twice = await orderedTwice(ctx, id, requested, confirmed);
  if (twice.length && !anyway) refuseAll('ORDERED_TWICE', twice, {}, null, MOST_NAMED);
  // Kept until the next Confirm, also when that one asks nothing.
  const confirmed_anyway = {
    confirmed_anyway_by: twice.length ? ctx.user!.id : null, confirmed_anyway_at: twice.length ? new Date().toISOString() : null,
    ordered_already: namedOrders(twice, 'orders'), drafts_asking_too: namedOrders(twice, 'drafts'),
  };
  const onOrder: OnOrder = {};
  await taxAtConfirm(ctx, PURCHASE_ORDER, { order, confirmed, onOrder });
  Object.assign(onOrder, await approvalOfOrder(ctx, press, PURCHASE_ORDER, { order, confirmed, onOrder, today, tell: { asked_although: confirmed_anyway.ordered_already, asked_although_drafts: confirmed_anyway.drafts_asking_too } }));
  // What an earlier request has told the approver is not true of an order that would not have been refused, ticked or not.
  if (!twice.length && order.asked_although) Object.assign(onOrder, { asked_although: null, asked_although_drafts: null });
  await writeLines(ctx, side, confirmed);
  await blankets.write();
  await writeRequested(ctx, requested);
  await writeOnOrder(ctx, outside);
  // The warehouses that something goes to, in the order of the lines, one in each line of the text.
  const deliver_to = [...new Set(confirmed.filter(({ line }) => whole(line.quantity) > 0 && line.warehouse).map(({ line }) => line.warehouse!))]
    .map((id) => warehouses.get(id)!).map(({ name, address }) => [name, ...addressLines(address)].join(', ').replace(/\s*\n\s*/g, ', ')).join('\n') || null;
  await writeOrder(ctx, side, order, confirmed, { ...onOrder, ...confirmed_anyway, deliver_to, has_outside_work: confirmed.some(({ next }) => next.work_to_do) });
  if (press.approvedByPressing) {
    // A line without a price counts for nothing in the total, so the answer names it.
    const unpriced = confirmed.filter(({ line }) => line.price == null && whole(line.quantity) > 0).map(({ line }) => String(line.line_number));
    const approved = approvedFor({ order, onOrder });
    return unpriced.length ? { outcome: 'approved_without_price', ...approved, lines: [...unpriced.slice(0, 10), ...(unpriced.length > 10 ? ['…'] : [])].join(', ') } : { outcome: 'approved', ...approved };
  }
}, { require: true }));

type OnPage = Parameters<typeof shownOfOrder>[0];
/**
 * Rule 85a. Read before the order is confirmed: if it cannot be read, nothing has happened yet. Whoever may not see what customers owe is told nothing, not even that something was left out.
 */
export const lateAtConfirm = async (ctx: OrderButton, customer: string) => (callerMay(ctx, MAY_ASK.sales) ? lateOf(ctx, customer) : null);

/** On the order itself, and in its row of a list. */
export const confirmSalesOrder = async (input: OnPage, ctx: ActionContext<'erp_sales_order', unknown>) => {
  const id = pressedOn(ctx, 'erp_keep_sales_orders');
  await makeRoom(ctx, ctx.record);
  const late = await lateAtConfirm(ctx, ctx.record.customer);
  const said = await confirmSales(ctx, id, shownOfOrder(input));
  if (!late) return said;
  return { ...said, outcome: said ? `${said.outcome}_and_late` : 'late', late };
};
export const confirmPurchaseOrder = async (input: OnPage & { confirm_anyway?: boolean }, ctx: ActionContext<'erp_purchase_order', unknown>) =>
  confirmPurchase(ctx, pressedOn(ctx, 'erp_keep_purchase_orders'), shownOfOrder(input), Boolean(input.confirm_anyway));

/**
 * For all ticked orders of a list, each by itself: an order that is refused holds up no other one. `orders` are in the order in which they are confirmed. The platform
 * ends a run after 30 seconds, so none is begun after 15.
 *
 * The list names the orders that are refused, and says no reason: the platform makes the sentence of a refusal when a body ends with it, and at no other time.
 * An unexpected error does not end the run either: the answer would hide which orders were confirmed before it.
 */
const confirmEach = async (ctx: OrderButton, started: number, object: OrderSide['object'], orders: { id: string; order_number: string | null }[], confirm: (id: string, at: number) => Promise<object | void>) => {
  const succeeded: string[] = [];
  const failed: { id: string; message: string }[] = [];
  for (const [at, { id, order_number }] of orders.entries()) {
    if (Date.now() - started > 15000) {
      failed.push({ id, message: await ctx.text('not_reached') });
      continue;
    }
    try {
      const answer = await confirm(id, at);
      // Somebody was asked, or it is confirmed.
      if (answer && 'people' in answer) failed.push({ id, message: await ctx.text('waits', { people: answer.people }) });
      else succeeded.push(id);
    } catch (thrown) {
      const refusal = thrown as { code?: string; message?: string } | undefined;
      const now = await rowsOf(ctx, object).findOne({ where: { id }, fields: ['id', 'status', 'approval'] });
      const why = now && now.status !== 'draft' ? 'not_a_draft' : now?.approval === 'pending' || refusal?.code === 'WAITS_FOR_APPROVAL' ? 'waiting' : refusal?.code === 'OPEN_TO_APPROVE' ? 'to_approve' : refusal?.code ? 'refused' : 'unexpected';
      if (why === 'unexpected') ctx.log.error('Confirm of ' + order_number + ' failed: ' + (refusal?.message ?? refusal));
      failed.push({ id, message: await ctx.text(why) });
    }
  }
  return { succeeded, failed };
};

/** Who confirms first reserves first, so sales orders are confirmed in the order of their promised dates, those without a date last. */
export const confirmSalesOrders = async (input: Ticked, ctx: ActionContext<'erp_sales_order', unknown>) => {
  const ticked = tickedOf(input, ctx);
  const started = Date.now();
  mayPressOn(ctx, ticked, 'erp_keep_sales_orders');
  const ranked: { order: AppRecord<'erp_sales_order'>; rank: string }[] = [];
  for (const order of (await byId(ctx, 'erp_sales_order', ticked)).values()) {
    const [line] = await ctx.api.object('erp_sales_order_line').find({
      where: { sales_order: order.id, promised_on: { $ne: null } }, fields: ['id', 'promised_on'], orderBy: [{ field: 'promised_on', order: 'asc' }], limit: 1,
    });
    ranked.push({ order, rank: (line ? dayText(line.promised_on) : 'none') + ' ' + order.order_number });
  }
  const orders = ranked.sort((a, b) => (a.rank < b.rank ? -1 : 1)).map(({ order }) => order);
  // Each customer once, of whom an order was confirmed or waits for an approval now.
  const late = new Map<string, string | null>();
  const named = new Set<string>();
  let waiting = false;
  const answer = await confirmEach(ctx, started, 'erp_sales_order', orders, async (id, at) => {
    const { customer } = orders[at];
    await makeRoom(ctx, orders[at]);
    if (!late.has(customer)) late.set(customer, await lateAtConfirm(ctx, customer));
    const said = await confirmSales(ctx, id, shownOfOrder());
    if (late.get(customer)) {
      named.add(customer);
      waiting ||= Boolean(said && 'people' in said);
    }
    return said;
  });
  if (!named.size) return answer;
  const names = await byId(ctx, 'erp_customer', [...named], ['name']);
  return { ...answer, outcome: waiting ? 'late_and_waiting' : 'late', late: [...named].map((customer) => `${names.get(customer)!.name}: ${late.get(customer)}`).join('\n') };
};
export const confirmPurchaseOrders = async (input: Ticked, ctx: ActionContext<'erp_purchase_order', unknown>) => {
  const ticked = tickedOf(input, ctx);
  const started = Date.now();
  mayPressOn(ctx, ticked, 'erp_keep_purchase_orders');
  const orders = [...(await byId(ctx, 'erp_purchase_order', ticked)).values()].sort((a, b) => (a.order_number! < b.order_number! ? -1 : 1));
  return confirmEach(ctx, started, 'erp_purchase_order', orders, (id) => confirmPurchase(ctx, id, shownOfOrder()));
};
