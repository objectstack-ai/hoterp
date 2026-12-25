import type { ActionContext } from '@objectstack/spec/ui';
import { rowsOf } from '../context.js';
import { dayText } from '../days.js';
import { PURCHASE_ORDER, SALES_ORDER } from '../drafts.js';
import { takeOutside, writeOnOrder } from '../outside/ordering.js';
import { mayPressOn, tickedOf, type Ticked } from '../pressed.js';
import { byId } from '../records.js';
import { takeTicked, type LinesButton, type OrderSide } from './order-buttons.js';

/**
 * Rule 30: the one change that a confirmed order takes. Either the lines of all orders get the date or none does. It runs once for all ticked
 * lines: the views of the lines name it (`bulkActionDefs`).
 */
const changeDates = async (input: Ticked, ctx: LinesButton, side: OrderSide, capability: string, field: 'promised_on' | 'expected_on', wanted?: string | null) => {
  const ticked = tickedOf(input, ctx);
  mayPressOn(ctx, ticked, capability);
  const date = wanted ? dayText(wanted) : null;
  return ctx.api.transaction(async () => {
    const lines = await takeTicked(ctx, side, ticked, ['confirmed'], 'dates');
    for (const { item, line_number, order } of lines) {
      const order_date = dayText(order.order_date);
      if (!date || date >= order_date) continue;
      const { code } = (await byId(ctx, 'erp_item', [item])).get(item)!;
      throw { code: 'BEFORE_ORDER_DATE', ...(field === 'promised_on' ? { reason: 'promised' } : {}), params: { line: String(line_number), item: code, date, order_date } };
    }
    // Rule 278 of docs/stages/05/design.md: *expected on* of the outside operations that these lines name.
    const outside = side.object === 'erp_purchase_order' ? await takeOutside(ctx, [...new Set(lines.map(({ order }) => order.id))]) : undefined;
    for (const { id } of lines) await rowsOf(ctx, `${side.object}_line`).update({ id, [field]: date });
    if (outside) await writeOnOrder(ctx, outside);
  }, { require: true });
};

export const changeSalesDates = (input: Ticked & { promised_on?: string | null }, ctx: ActionContext<'erp_sales_order_line', unknown>) =>
  changeDates(input, ctx, SALES_ORDER, 'erp_keep_sales_orders', 'promised_on', input.promised_on);
export const changePurchaseDates = (input: Ticked & { expected_on?: string | null }, ctx: ActionContext<'erp_purchase_order_line', unknown>) =>
  changeDates(input, ctx, PURCHASE_ORDER, 'erp_keep_purchase_orders', 'expected_on', input.expected_on);
