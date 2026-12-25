import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx } from '../context.js';
import type { OrderLine } from '../goods/orders.js';
import { inDecimals, whole } from '../quantities.js';

/** What the buttons of a purchase order ask of suppliers' bills: rules 31 and 32 of docs/stages/02/design.md. **Card 6 owns this file.** What the hooks of bills and orders need is in src/money/supplier-bills.ts. */

/**
 * For Confirm, for each line after `LESS_THAN_DELIVERED`: a line is not lowered to less than is billed of it (rule 31). A bill for more than was ordered, which was accepted, holds up no Confirm that
 * lowers nothing.
 */
export const refuseBelowBilled = (line: OrderLine, ordered_quantity: number, { decimals }: AppRecord<'erp_item'>, params: { line: string; item: string }) => {
  const billed = whole(line.billed_quantity ?? 0);
  if (whole(ordered_quantity) >= whole(line.ordered_quantity) || whole(ordered_quantity) >= billed) return;
  const inWords = (count: number) => inDecimals(count, Number(decimals));
  throw { code: 'LESS_THAN_DELIVERED', reason: 'billed', params: { ...params, quantity: inWords(whole(ordered_quantity)), billed: inWords(billed) } };
};
/** For Cancel, after `ORDER_HAS_MOVED`: not while a line has something billed (rule 32). */
export const billedAtCancel = async (ctx: Ctx, order: string, document: string) => {
  const [line] = await ctx.api.object('erp_purchase_order_line').find({ where: { purchase_order: order, billed_quantity: { $gt: 0 } }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 1 });
  if (!line) return;
  const item = (await ctx.api.object('erp_item').findOne({ where: { id: line.item } }))!;
  throw { code: 'ORDER_HAS_MOVED', reason: 'billed', params: { document, line: String(line.line_number), item: item.code!, billed: inDecimals(whole(line.billed_quantity), Number(item.decimals)) } };
};
