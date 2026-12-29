import type { HookContext } from '@objectstack/spec/data';
import { asEntered, rowsOf } from '../context.js';
import { refuseUnitEntered } from '../units-entered.js';
import { writeEach } from '../write-each.js';

/**
 * Prices, supplier items and bills of materials store the code of their item, as balances and reorder levels do, because their lists are sorted by it. Each
 * takes it on every save. When the code of an item changes, its prices are written, then its supplier items, then its bills, in one transaction with the
 * item and after the item's own row. How many rows an item may have is counted before (item-as-saved.ts). What is saved by somebody else in that instant may
 * keep the old code until it is saved again. No action writes prices and supplier items, so they have no place in the *Order of writes*. Activate and New
 * Version write bills, and take the item first.
 *
 * A bill takes its code in the hook that keeps it a draft (production/bills.ts), and Activate writes the one it reads.
 *
 * A unit that somebody enters and the item does not have is refused, as on a line: no order would ever find a price for it.
 */
export const itemCodeStored = async (ctx: HookContext<'erp_sales_price' | 'erp_supplier_item', 'beforeInsert' | 'beforeUpdate'>) => {
  const line = { ...ctx.previous, ...ctx.input };
  if (typeof line.item !== 'string') return; // the platform asks for an item, and the function below writes the code itself
  const item = await ctx.api.object('erp_item').findOne({ where: { id: line.item }, fields: ['id', 'code', 'base_unit'] });
  if (!item) return; // the platform refuses an item that does not exist
  ctx.input.item_code = item.code;
  await refuseUnitEntered(ctx, line, item);
};
export const itemCodeChanged = async (ctx: HookContext<'erp_item', 'afterUpdate'>) => {
  const item = ctx.previous!.id;
  const { code: item_code } = (await ctx.api.object('erp_item').findOne({ where: { id: item }, fields: ['id', 'code'] }))!;
  for (const object of ['erp_sales_price', 'erp_supplier_item', 'erp_bill_of_materials'] as const) await writeEach(ctx, object, item, { item_code });
};

/** Rule 25a for a price or a supplier item that comes back from the recycle bin: refused as if it were entered now, and then with the code that the item has by now. */
export const itemCodeRefused = (ctx: HookContext<'erp_sales_price' | 'erp_supplier_item', 'beforeRestore'>) => itemCodeStored(asEntered(ctx));
export const itemCodeRestored = async (ctx: HookContext<'erp_sales_price' | 'erp_supplier_item', 'afterRestore'>) => {
  const { id, item, item_code } = ctx.result;
  const now = await ctx.api.object('erp_item').findOne({ where: { id: item }, fields: ['id', 'code'] });
  if (now && now.code !== item_code) await rowsOf(ctx, ctx.object).update({ id, item_code: now.code });
};
