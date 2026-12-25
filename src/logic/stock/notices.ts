import type { HookContext } from '@objectstack/spec/data';
import { rowsOf } from '../context.js';
import { inDecimals, whole } from '../quantities.js';

/**
 * Rule 25: what a low stock notice says, in the company's language. Everybody who gets the notice reads the same stored words, and a job cannot
 * declare `texts`, so the hourly check writes the row without them. The quantities are in the item's base unit and decimals.
 */
export const lowStockNotice = async (ctx: HookContext<'erp_low_stock_notice', 'beforeInsert'>) => {
  const level = (await ctx.api.object('erp_reorder_level').findOne({ where: { id: ctx.input.level! } }))!;
  const item = (await ctx.api.object('erp_item').findOne({ where: { id: level.item }, fields: ['id', 'name', 'decimals'] }))!;
  const { name: warehouse } = (await ctx.api.object('erp_warehouse').findOne({ where: { id: level.warehouse }, fields: ['id', 'name'] }))!;
  const quantity = (value: unknown) => inDecimals(whole(value), Number(item.decimals));
  const numbers = {
    usable: quantity(level.usable_quantity), projected: quantity(level.projected_quantity), minimum: quantity(level.minimum),
    to_order: quantity(level.suggested_quantity), target: quantity(level.target),
  };
  ctx.input.title = await ctx.text('title', { item: item.name, warehouse });
  ctx.input.message = ctx.input.keeper ? await ctx.text('message', numbers) : await ctx.text('message_without_keeper', { ...numbers, warehouse });
};

/**
 * Rule 42: what the notice says when more of an item is reserved than can be used, in the company's language too. The
 * hourly check gives it the item, the warehouse and the keeper. The notice opens the item, where the button is.
 */
export const reservedBeyondNotice = async (ctx: HookContext<'erp_reserved_beyond_notice', 'beforeInsert'>) => {
  const nameOf = async (object: 'erp_item' | 'erp_warehouse', id: string): Promise<string> => (await rowsOf(ctx, object).findOne({ where: { id }, fields: ['id', 'name'] })).name;
  const item = await nameOf('erp_item', ctx.input.item!);
  const warehouse = await nameOf('erp_warehouse', ctx.input.warehouse!);
  ctx.input.title = await ctx.text('title', { item, warehouse });
  ctx.input.message = ctx.input.keeper ? await ctx.text('message') : await ctx.text('message_without_keeper', { warehouse });
};
