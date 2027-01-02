import type { HookContext } from '@objectstack/spec/data';
import { rowsOf, type Ctx } from '../context.js';

/**
 * What the line of an order is found by where somebody picks it, on a delivery, a receipt or a purchase order: the number of the order, the code of the item and its name, as
 * they were when the order was last confirmed. A search reads only what the line itself stores, never its order or its item. Confirm writes it, and the hook below on a
 * line that is saved as a confirmed one. The line of a purchase request has the same with the number of the request, from Submit or *Set Item*.
 */
export const searchTextOf = (order_number: string, { code, name }: { code: string; name: string | null }) => [order_number, code, name].join(' ');

type Saved<Line extends 'erp_blanket_sales_order_line' | 'erp_blanket_purchase_order_line' | 'erp_sales_order_line' | 'erp_purchase_order_line' | 'erp_purchase_request_line'> = HookContext<Line, 'beforeInsert'>;

const itemOf = (ctx: { api: Ctx['api'] }, id: string | null | undefined) => ctx.api.object('erp_item').findOne({ where: { id }, fields: ['id', 'code', 'name'] });
const searchTextOnLine = async (ctx: Saved<'erp_sales_order_line'> | Saved<'erp_purchase_order_line'> | Saved<'erp_blanket_sales_order_line'> | Saved<'erp_blanket_purchase_order_line'>, object: string, id: string | undefined) => {
  const order = await rowsOf(ctx, object).findOne({ where: { id }, fields: ['id', 'order_number'] });
  const item = await itemOf(ctx, ctx.input.item);
  if (order && item) ctx.input.search_text = searchTextOf(order.order_number, item); // the platform refuses the line otherwise
};

/** Confirm writes the text that an order line is found by. A line that is confirmed already when it is saved, as those of the demo company are, gets it here. */
export const searchTextOfSalesLine = (ctx: Saved<'erp_sales_order_line'>) => searchTextOnLine(ctx, 'erp_sales_order', ctx.input.sales_order);
export const searchTextOfPurchaseLine = (ctx: Saved<'erp_purchase_order_line'>) => searchTextOnLine(ctx, 'erp_purchase_order', ctx.input.purchase_order);
/** The same for the lines of blanket orders. */
export const searchTextOfBlanketSalesLine = (ctx: Saved<'erp_blanket_sales_order_line'>) => searchTextOnLine(ctx, 'erp_blanket_sales_order', ctx.input.blanket_sales_order);
export const searchTextOfBlanketPurchaseLine = (ctx: Saved<'erp_blanket_purchase_order_line'>) => searchTextOnLine(ctx, 'erp_blanket_purchase_order', ctx.input.blanket_purchase_order);
/** The same for a line of a purchase request, which Submit writes. */
export const searchTextOfRequestLine = async (ctx: Saved<'erp_purchase_request_line'>) => {
  const request = await ctx.api.object('erp_purchase_request').findOne({ where: { id: ctx.input.purchase_request }, fields: ['id', 'request_number'] });
  const item = await itemOf(ctx, ctx.input.item);
  if (request && item) ctx.input.search_text = searchTextOf(request.request_number!, item);
};
