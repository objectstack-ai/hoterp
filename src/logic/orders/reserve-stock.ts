import type { ActionContext } from '@objectstack/spec/ui';
import type { Ctx, Row } from '../context.js';
import { dayText } from '../days.js';
import { SALES_ORDER } from '../drafts.js';
import { mayPressOn, tickedOf, type Ticked } from '../pressed.js';
import { fromWhole, whole } from '../quantities.js';
import { createMissingBalances, lockStock } from '../stock/posting.js';
import { daysAhead, placesOf, shareFree } from '../stock/reserving.js';
import { pressedOn, refuseState, takeOwn, takeTicked } from './order-buttons.js';

const CAPABILITY = 'erp_reserve_stock';

/** *Reserve Stock*, rule 41, whatever the day of a line (rule 266 of docs/stages/05/design.md). The order is taken by a write that changes how it reserves, so that a Reopen or a posting under way is over or waits. */
export const reserveStock = async (_input: unknown, ctx: ActionContext<'erp_sales_order', unknown>) => {
  const id = pressedOn(ctx, CAPABILITY);
  const Line = ctx.api.object('erp_sales_order_line');
  const openLines = () => Line.find({ where: { sales_order: id, open_quantity: { $gt: 0 } }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 1000 });
  if (ctx.record.status === 'confirmed') await createMissingBalances(ctx, [], placesOf(await openLines()));
  return ctx.api.transaction(async () => {
    const order = await takeOwn(ctx, 'erp_sales_order', id, [['confirmed', 'confirmed']]);
    const today = dayText(order.today);
    if (order.reserve_stock !== 'when_confirmed') await ctx.api.object('erp_sales_order').update({ id, reserve_stock: 'when_confirmed', reserve_days_ahead: await daysAhead(ctx) });
    const lines = await openLines();
    await lockStock(ctx, placesOf(lines), today);
    for (const { line, reserved } of await shareFree(ctx, lines, today)) await Line.update({ id: line.id, reserved_quantity: fromWhole(reserved) });
  }, { require: true });
};

/**
 * *Release*, rule 41: the lines give back what they hold, and their orders reserve by hand from then on, or the job of rule 43 would take it again. What is given
 * back is free for others as soon as this is done. It needs no lock on the stock: whoever reads in between still counts it as reserved.
 */
const release = async (ctx: Ctx, lines: { id: string; reserved_quantity?: number | null }[], orders: Iterable<Row>) => {
  for (const { id, first_confirmed_at, order_number, reserve_stock } of orders) {
    if (!first_confirmed_at) refuseState({ order_number, status: 'draft' });
    if (reserve_stock !== 'by_hand') await ctx.api.object('erp_sales_order').update({ id, reserve_stock: 'by_hand' });
  }
  for (const { id, reserved_quantity } of lines) if (whole(reserved_quantity)) await ctx.api.object('erp_sales_order_line').update({ id, reserved_quantity: 0 });
};

/** On the order. */
export const releaseStock = async (_input: unknown, ctx: ActionContext<'erp_sales_order', unknown>) => {
  const id = pressedOn(ctx, CAPABILITY);
  return ctx.api.transaction(async () => {
    const order = await takeOwn(ctx, 'erp_sales_order', id, [['confirmed', 'confirmed'], ['draft', 'draft']]);
    await release(ctx, await ctx.api.object('erp_sales_order_line').find({ where: { sales_order: id, reserved_quantity: { $gt: 0 } }, limit: 1000 }), [order]);
  }, { require: true });
};

/** On ticked lines. */
export const releaseLines = async (input: Ticked, ctx: ActionContext<'erp_sales_order_line', unknown>) => {
  const ticked = tickedOf(input, ctx);
  mayPressOn(ctx, ticked, CAPABILITY);
  return ctx.api.transaction(async () => {
    const lines = await takeTicked(ctx, SALES_ORDER, ticked, ['confirmed', 'draft']);
    await release(ctx, lines, new Map(lines.map(({ order }) => [order.id, order])).values());
  }, { require: true });
};
