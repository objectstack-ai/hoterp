import type { AppRecord } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import { fromCoins, inCoins } from '../amounts.js';
import { rowsOf, type Ctx } from '../context.js';
import type { GoodsLine } from '../goods/documents.js';
import type { AnyOrder, OrderLine, TakenOrder } from '../goods/orders.js';
import { pressedBy } from '../pressed.js';
import type { CheckedLine } from '../stock/lines.js';
import { rowsById } from '../records.js';
import { decidedOnce } from './decided-once.js';
import { rowsNaming } from './goods-days.js';
import type { OnOrder } from './tax-on-orders.js';

/** **Deliver only after the deposit**: rule 61a of docs/stages/03/design.md. */
type SalesOrder = AppRecord<'erp_sales_order'>;
type Asks = Pick<SalesOrder, 'id' | 'currency' | 'deposit_amount'>;

/** Whether the switch in Settings is on. */
const isAsked = async (ctx: Ctx) => Boolean(await decidedOnce(ctx, 'deliver_after_deposit'));

/**
 * What these orders are still short of their deposits, by their ids, in the smallest coins, and nothing of an order whose deposit is in. Collected is, of the deposits that name the order, what is open and what was matched
 * with bills of this order. So it is what the entries of a deposit add up to without those matches: money that was paid back, written off or reversed is gone from it.
 *
 * ⛔ From the entries alone, which are read at once: what is open changes with them, and somebody may post a bill between two reads.
 */
const shortOf = async (ctx: Ctx, orders: Asks[]) => {
  const ids = orders.map(({ id }) => id);
  const deposits = new Map((await rowsNaming(ctx, 'erp_receivable', 'order', ids, ['order', 'kind'])).filter(({ kind }) => kind === 'deposit').map(({ id, order }) => [id as string, order as string]));
  const entries = await rowsNaming(ctx, 'erp_receivable_entry', 'receivable', [...deposits.keys()], ['receivable', 'kind', 'amount', 'settled_with']);
  const bills = new Map([...(await rowsById(ctx, 'erp_receivable', entries.map(({ settled_with }) => settled_with), ['kind', 'source_record']))].filter(([, { kind }]) => kind === 'bill').map(([id, { source_record }]) => [id, source_record as string]));
  const lines = await rowsNaming(ctx, 'erp_sales_bill_line', 'sales_bill', [...new Set(bills.values())], ['sales_bill', 'sales_order']);
  const billed = new Set(lines.map(({ sales_bill, sales_order }) => sales_bill + ' ' + sales_order));
  const short = new Map<string, bigint>();
  for (const { id, currency, deposit_amount } of orders) {
    let missing = inCoins(deposit_amount ?? 0, currency);
    // An amount that was paid is below zero on what the customer owes.
    for (const { receivable, amount, settled_with } of entries)
      if (deposits.get(receivable) === id && !billed.has(bills.get(settled_with) + ' ' + id)) missing += inCoins(amount, currency);
    if (missing > 0n) short.set(id, missing);
  }
  return short;
};

/** Whether the accounts manager let the order through for a deposit that is as high as this one. */
const isLetThrough = ({ currency, deposit_amount, deposit_waived_amount }: SalesOrder) => deposit_waived_amount != null && inCoins(deposit_amount ?? 0, currency) <= inCoins(deposit_waived_amount, currency);

/** For Post of a delivery that is no return, after the document and its orders are read. The message names no amount: whoever posts deliveries may not see prices. */
export const depositAtDelivery = async (ctx: Ctx, { document, checked, orders, named }: { document: string; checked: CheckedLine<GoodsLine>[]; orders: Map<string, TakenOrder>; named: Map<string, OrderLine> }) => {
  const behind = new Set(checked.map(({ line }) => orders.get(named.get(line.order_line!)!.sales_order as string)! as TakenOrder & SalesOrder));
  const asking = [...behind].filter((order) => Number(order.deposit_amount ?? 0) > 0 && !isLetThrough(order));
  if (!asking.length || !(await isAsked(ctx))) return;
  const short = await shortOf(ctx, asking);
  const waiting = asking.filter(({ id }) => short.has(id)).map(({ order_number }) => order_number as string);
  if (waiting.length) throw { code: 'DEPOSIT_NOT_IN', params: { document, orders: waiting.sort().join(', ') } };
};

const NOT_LET_THROUGH = { deposit_waived_amount: null, deposit_waived_by: null, deposit_waived_at: null };
/** For Confirm of a sales order, after `taxAtConfirm`: an order that asks for a higher deposit than it was let through for waits for it again. */
export const depositAtConfirm = ({ order, onOrder }: { order: AnyOrder; onOrder: OnOrder }) => {
  const { deposit_waived_amount, currency } = order as AnyOrder & SalesOrder;
  if (deposit_waived_amount != null && inCoins((onOrder as Partial<SalesOrder>).deposit_amount ?? 0, currency) > inCoins(deposit_waived_amount, currency)) Object.assign(onOrder, NOT_LET_THROUGH);
};

type OnOrderPage = ActionContext<'erp_sales_order', unknown>;
/** The order of the button, held, when it is still as it was read before that. */
const onHeldOrder = async <T>(ctx: OnOrderPage, work: (order: SalesOrder, document: string) => Promise<T>) => {
  pressedBy(ctx, 'erp_manage_money');
  const Order = ctx.api.object('erp_sales_order');
  const where = { id: ctx.recordId };
  const read = async () => {
    const order = await Order.findOne({ where });
    if (!order) throw { code: 'DOCUMENT_NOT_FOUND' };
    return order;
  };
  const seen = (order: SalesOrder) => JSON.stringify([order.status, order.revision, String(order.deposit_amount ?? ''), String(order.deposit_waived_amount ?? ''), String(order.deposit_waived_at ?? '')]);
  const first = await read();
  let answer: T;
  await ctx.api.transaction(async () => {
    const document = first.order_number!;
    if ((await Order.update({ status: first.status }, { multi: true, where: { ...where, status: first.status } })) !== 1) throw { code: 'ORDER_JUST_CHANGED', params: { document } };
    const order = await read();
    if (seen(order) !== seen(first)) throw { code: 'ORDER_JUST_CHANGED', params: { document } };
    answer = await work(order, document);
  }, { require: true });
  return answer!;
};

/** *Deliver without Deposit*: goods leave for this order from now on, until a later Confirm asks for a higher deposit. When the deposit is in, it says so and writes nothing. */
export const deliverWithoutDeposit = (_input: unknown, ctx: OnOrderPage) => onHeldOrder(ctx, async (order, document): Promise<{ outcome?: 'is_in' }> => {
  const refuse = (reason: string) => { throw { code: 'NO_DEPOSIT_TO_WAIVE', reason, params: { document } }; };
  if (order.status !== 'confirmed') refuse('not_confirmed');
  if (!(Number(order.deposit_amount ?? 0) > 0)) refuse('none');
  if (!(await isAsked(ctx))) refuse('off');
  if (!(await shortOf(ctx, [order])).size) return { outcome: 'is_in' };
  await ctx.api.object('erp_sales_order').update({ id: order.id, deposit_waived_amount: order.deposit_amount, deposit_waived_by: ctx.user!.id, deposit_waived_at: new Date().toISOString() });
  return {};
});

/** *Ask for the Deposit Again*, in every state of the order: a closed one may be reopened. What was delivered stays. */
export const askForDepositAgain = (_input: unknown, ctx: OnOrderPage) => onHeldOrder(ctx, async (order, document) => {
  if (order.deposit_waived_amount == null) throw { code: 'DEPOSIT_NOT_WAIVED', params: { document } };
  await ctx.api.object('erp_sales_order').update({ id: order.id, ...NOT_LET_THROUGH });
});

/** The order that the page asks for. */
const askedFor = (where: unknown): string | undefined => {
  if (!where || typeof where !== 'object') return undefined;
  const { sales_order, $and } = where as { sales_order?: unknown; $and?: unknown[] };
  const id = (sales_order as { $eq?: unknown } | undefined)?.$eq ?? sales_order;
  return typeof id === 'string' ? id : ($and ?? []).map(askedFor).find(Boolean);
};

/**
 * For the hook of `erp_order_deposit`: the one row of the order that is asked for, with what is missing of its deposit. Zero says that it is in. The row is there when the order asks for none too, or the page would say
 * that something is missing. It has no `id`, because the page would then show *System information* of it. ⛔ Nothing is written, and of all orders at once nobody asks.
 */
export const showDepositMissing = async (hook: Ctx & { input?: unknown; result?: unknown }) => {
  if (hook.session?.isSystem) return;
  const id = askedFor((hook.input as { options?: { where?: unknown } } | undefined)?.options?.where);
  if (!id || !Array.isArray(hook.result)) return;
  const order = (await rowsOf(hook, 'erp_sales_order').findOne({ where: { id }, fields: ['id', 'currency', 'deposit_amount', 'first_confirmed_at'] } as never)) as SalesOrder | null;
  if (!order) return;
  const asks = order.first_confirmed_at && Number(order.deposit_amount ?? 0) > 0;
  hook.result = [{ sales_order: id, currency: order.currency, missing: asks ? fromCoins((await shortOf(hook, [order])).get(id) ?? 0n, order.currency!) : null }];
};
