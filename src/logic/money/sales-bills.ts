import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx } from '../context.js';
import type { GoodsLine } from '../goods/documents.js';
import type { moveOrderLines } from '../goods/moving.js';
import type { OrderLine } from '../goods/orders.js';
import { whole } from '../quantities.js';
import { byId, rowsById } from '../records.js';
import { refuseAll } from '../refusals.js';
import { daysFrom, goodsByDay, goodsKey, lastDayOn, rowsNaming, type GoodsDay } from './goods-days.js';

/** What the buttons of stages 1 and 2 ask of bills to customers. **Card 3 owns this file.** What the hooks of bills and orders need is in src/money/sales-bills.ts. */

/**
 * Why goods cannot be taken back when that is so on one of these days, or nothing when it is so on none. `billed` when it is so today, and else `billed_then` with the last such day: from the next
 * one on it is possible.
 */
const billedUntil = (states: GoodsDay[], isSo: (state: GoodsDay) => boolean, today: string): { reason: 'billed' } | { reason: 'billed_then'; date: string } | undefined => {
  const until = lastDayOn(states, isSo, today);
  return until === undefined ? undefined : until === today ? { reason: 'billed' } : { reason: 'billed_then', date: until };
};
/** The numbers of the posted bills with these goods lines, in one text for each line, without the bills in `except`. */
export const billsNaming = async (ctx: Ctx, side: 'sales' | 'purchase', field: 'order_line' | 'movement_line', ids: string[], except: string[] = []) => {
  const [object, bill] = [`erp_${side}_bill`, `${side}_bill`];
  const found = await rowsNaming(ctx, `${object}_line`, field, ids, [field, bill]);
  const posted = await rowsById(ctx, object, found.map((line) => line[bill]), ['status', 'kind', 'bill_number']);
  const numbers = new Map(ids.map((id) => [id, new Set<string>()]));
  for (const line of found) {
    const { status, kind, bill_number } = posted.get(line[bill])!;
    if (status === 'posted' && kind !== 'credit' && !except.includes(line[bill])) numbers.get(line[field])!.add(bill_number);
  }
  return new Map([...numbers].map(([id, some]) => [id, [...some].sort().slice(0, 20).join(', ')]));
};

/**
 * For Reverse of a delivery or a return of one, when its orders are held and before anything is written: rule 40 as stage 3 has it. `named` are the order lines, by id, as they are now, and `moved`
 * what they will be. Refuses with `GOODS_ARE_BILLED`.
 *
 * On no day from the reversal's date on may more be *to credit* on a line than before. What was billed and delivered counts by its dates, as in rule 52, and what is still to be replaced as it is
 * today: no document says on which day an order line was open. The reversal of a return takes goods off *to credit* and never adds any.
 */
export const billedAtReversal = async (ctx: Ctx, { lines, moved, items, date, today, document, isReturn }: {
  lines: GoodsLine[]; named: Map<string, OrderLine>; moved: ReturnType<typeof moveOrderLines>; items: Map<string, AppRecord<'erp_item'>>;
  date: string; today: string; document: string; isReturn: boolean;
}) => {
  // Nobody bills these orders meanwhile. Of a line that nothing was ever billed of, nothing is to credit.
  const maybeBilled = isReturn ? [] : moved.filter(({ order_line }) => date < today || whole(order_line.billed_quantity ?? 0) > 0);
  if (!maybeBilled.length) return;
  const ids = maybeBilled.map(({ order_line }) => order_line.id);
  const days = await goodsByDay(ctx, 'sales', { orderLines: ids, movementLines: [] });
  const coming = (line: OrderLine) => Math.min(whole(line.to_replace_quantity), whole(line.open_quantity));
  const found = [];
  for (const { order_line, change } of maybeBilled) {
    const after = { ...order_line, ...change };
    const gone = whole(order_line.delivered_quantity) - whole(after.delivered_quantity);
    const toCredit = (state: GoodsDay, line: OrderLine, less: number) => Math.max(0, state.billed - (state.moved - less) - coming(line));
    const states = daysFrom(days.get(goodsKey({ order_line: order_line.id })!), date);
    const until = billedUntil(states, (state) => toCredit(state, after, gone) > toCredit(state, order_line, 0), today);
    if (!until) continue;
    found.push({ order_line, until, line: lines.filter((line) => line.order_line === order_line.id).map(({ line_number }) => line_number).join(', ') });
  }
  if (!found.length) return;
  const bills = await billsNaming(ctx, 'sales', 'order_line', ids);
  refuseAll('GOODS_ARE_BILLED', found.map(({ order_line, until: { reason, ...then }, line }) => ({
    reason, params: { line, goods: items.get(order_line.item)!.code, ...(reason === 'billed' ? { bills: bills.get(order_line.id)! } : then) },
  })), { document });
};

/**
 * For Reverse of a stock movement, when it is held and before anything is written. Refuses with `GOODS_ARE_BILLED`.
 *
 * All of the movement comes back. Goods that were sold may be billed on no day from the reversal's date on: rule 52 holds without an order as well, so the bill is reversed first, and not as of a
 * later day. A supplier may bill ahead (rule 70), so for goods that were bought only a bill that is in force counts.
 */
export const billedOnMovement = async (ctx: Ctx, movement: AppRecord<'erp_stock_movement'>, { date, today, document }: { date: string; today: string; document: string }) => {
  if (!movement.customer && !movement.supplier) return;
  const sold = movement.reason === 'sale';
  const maybeBilled = await ctx.api.object('erp_stock_movement_line').find({
    where: { stock_movement: movement.id, ...(sold && date < today ? {} : { billed_quantity: { $gt: 0 } }) }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 500,
  });
  if (!maybeBilled.length) return;
  const days = sold ? await goodsByDay(ctx, 'sales', { orderLines: [], movementLines: maybeBilled.map((line) => line.id) }) : new Map<string, GoodsDay[]>();
  const found = maybeBilled.flatMap((line) => {
    const states = daysFrom(days.get(goodsKey({ movement_line: line.id })!), date, { moved: -whole(line.base_quantity) });
    const until = sold ? billedUntil(states, ({ billed, moved }) => billed > moved, today) : { reason: 'billed' as const };
    return until ? [{ line, until }] : [];
  });
  if (!found.length) return;
  const goods = await byId(ctx, 'erp_item', found.map(({ line }) => line.item), ['code']);
  const bills = await billsNaming(ctx, sold ? 'sales' : 'purchase', 'movement_line', found.map(({ line }) => line.id));
  refuseAll('GOODS_ARE_BILLED', found.map(({ line, until: { reason, ...then } }) => ({
    reason, params: { line: String(line.line_number), goods: goods.get(line.item!)!.code, ...(reason === 'billed' ? { bills: bills.get(line.id)! } : then) },
  })), { document });
};
