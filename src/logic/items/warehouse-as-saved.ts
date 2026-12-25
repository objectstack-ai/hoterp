import type { HookContext } from '@objectstack/spec/data';
import { RESULTS_OF_RUN } from '../../objects/results-of-run.js';
import { rowsOf } from '../context.js';
import { refuseWarehouseOfWorkOrders } from '../production/items-in-making.js';
import { inDecimals, whole } from '../quantities.js';
import { deleteEach } from '../write-each.js';

/**
 * Rule 11: a warehouse that holds stock cannot be made inactive, and none with open lines of live orders or submitted requests: *What changes in
 * stage 1's rules* in docs/stages/02/design.md.
 */
export const warehouseInactive = async (ctx: HookContext<'erp_warehouse', 'beforeUpdate'>) => {
  const { id, code } = { ...ctx.previous!, ...ctx.input };
  const balance = await ctx.api.object('erp_stock_balance').findOne({ where: { warehouse: id, on_hand: { $gt: 0 } } });
  if (balance) {
    const item = (await ctx.api.object('erp_item').findOne({ where: { id: balance.item } }))!;
    const on_hand = inDecimals(whole(balance.on_hand), Number(item.decimals));
    throw { code: 'WAREHOUSE_HOLDS_STOCK', params: { warehouse: code, item: item.code, on_hand } };
  }
  // Nothing is open but on live orders, reopened ones included, and on submitted requests.
  const numbers: string[] = [];
  for (const [object, number] of [['erp_sales_order', 'order_number'], ['erp_purchase_order', 'order_number'], ['erp_purchase_request', 'request_number']] as const) {
    const field = object.slice(4);
    const lines = await rowsOf(ctx, object + '_line').find({ where: { warehouse: id, open_quantity: { $gt: 0 } }, fields: ['id', field], limit: 1000 });
    const heads = [...new Set(lines.map((line) => line[field]))];
    if (heads.length)
      numbers.push(...(await rowsOf(ctx, object).find({ where: { id: { $in: heads } }, fields: ['id', number], limit: 1000 })).map((head) => head[number]).sort());
  }
  if (numbers.length)
    throw { code: 'WAREHOUSE_HAS_ORDERS', params: { warehouse: code, orders: [...numbers.slice(0, 10), ...(numbers.length > 10 ? ['…'] : [])].join(', ') } };
  await refuseWarehouseOfWorkOrders(ctx, { id, code });
};

/**
 * A warehouse that nothing refers to can be deleted, like an unused item: item-as-saved.ts. Its reorder levels, of which there may be thousands, go in
 * one call: one after the other, 5,000 do not go within the 30 seconds. ⚠️ Beside somebody who presses *Order* on several of them, the database can
 * stop one of the two. Nothing of that one is written then, and it works when pressed again.
 * ⛔ No write to the warehouse to make them wait for each other: it works, but then whoever ordered last is shown as the last who changed the warehouse.
 */
export const unusedWarehouseDeleted = async (ctx: HookContext<'erp_warehouse', 'beforeDelete'>) => {
  const warehouse = ctx.previous!.id;
  await ctx.api.object('erp_reorder_level').delete({ multi: true, where: { warehouse } });
  for (const result of RESULTS_OF_RUN) await rowsOf(ctx, result).delete({ multi: true, where: { warehouse } });
  if (await ctx.api.object('erp_stock_ledger').findOne({ where: { warehouse }, fields: ['id'] })) return;
  await deleteEach(ctx, 'erp_stock_balance', { warehouse, on_hand: 0 });
};
