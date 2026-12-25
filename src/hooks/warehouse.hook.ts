import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { RESULTS_OF_RUN } from '../objects/planning-fields.js';
import { DELETE_EACH } from '../posting/delete-each.js';
import { QUANTITIES } from '../posting/quantities.js';
import { refusals } from '../posting/refusals.js';
import { warehouseOfWorkOrders } from '../production/items-in-making.js';

/**
 * Rule 11: a warehouse that holds stock cannot be made inactive, and none with open lines of live orders or submitted requests: *What changes in
 * stage 1's rules* in docs/stages/02/design.md. ⛔ What a live work order adds (stage 4) is in src/production/items-in-making.ts.
 */
export const KeepWarehouseWithStock = defineHook({
  name: 'erp_warehouse_with_stock',
  label: 'A warehouse that holds stock or has open orders stays active',
  object: 'erp_warehouse',
  events: ['beforeUpdate'],
  condition: P`record.active != true && previous.active == true`,
  runAs: 'system',
  refusals: refusals('WAREHOUSE_HOLDS_STOCK', 'WAREHOUSE_HAS_ORDERS'),
  body: {
    language: 'js',
    source: `${QUANTITIES}
      const { id, code } = { ...ctx.previous, ...ctx.input };
      const balance = await ctx.api.object('erp_stock_balance').findOne({ where: { warehouse: id, on_hand: { $gt: 0 } } });
      if (balance) {
        const item = await ctx.api.object('erp_item').findOne({ where: { id: balance.item } });
        const on_hand = inDecimals(whole(balance.on_hand), Number(item.decimals));
        throw { code: 'WAREHOUSE_HOLDS_STOCK', params: { warehouse: code, item: item.code, on_hand } };
      }
      // Nothing is open but on live orders, reopened ones included, and on submitted requests.
      const numbers = [];
      for (const [object, number] of [['erp_sales_order', 'order_number'], ['erp_purchase_order', 'order_number'], ['erp_purchase_request', 'request_number']]) {
        const field = object.slice(4);
        const lines = await ctx.api.object(object + '_line').find({ where: { warehouse: id, open_quantity: { $gt: 0 } }, fields: ['id', field], limit: 1000 });
        const heads = [...new Set(lines.map((line) => line[field]))];
        if (heads.length)
          numbers.push(...(await ctx.api.object(object).find({ where: { id: { $in: heads } }, fields: ['id', number], limit: 1000 })).map((head) => head[number]).sort());
      }
      if (numbers.length)
        throw { code: 'WAREHOUSE_HAS_ORDERS', params: { warehouse: code, orders: [...numbers.slice(0, 10), ...(numbers.length > 10 ? ['…'] : [])].join(', ') } };
      ${warehouseOfWorkOrders}
    `,
    capabilities: ['api.read'],
    timeoutMs: 5_000,
  },
});

/**
 * A warehouse that nothing refers to can be deleted, like an unused item: item.hook.ts. Its reorder levels, of which there may be thousands, go in
 * one call: one after the other, 5,000 do not go within the 30 seconds. ⚠️ Beside somebody who presses *Order* on several of them, the database can
 * stop one of the two. Nothing of that one is written then, and it works when pressed again.
 * ⛔ No write to the warehouse to make them wait for each other: it works, but then whoever ordered last is shown as the last who changed the warehouse.
 */
export const DeleteUnusedWarehouse = defineHook({
  name: 'erp_unused_warehouse',
  label: 'An unused warehouse goes with its reorder levels and its part of the plan',
  object: 'erp_warehouse',
  events: ['beforeDelete'],
  runAs: 'system', // who keeps the warehouses may not delete a reorder level
  body: {
    language: 'js',
    source: `${DELETE_EACH}
      const warehouse = ctx.previous.id;
      await ctx.api.object('erp_reorder_level').delete({ multi: true, where: { warehouse } });
      for (const result of ${JSON.stringify(RESULTS_OF_RUN)}) await ctx.api.object(result).delete({ multi: true, where: { warehouse } });
      if (await ctx.api.object('erp_stock_ledger').findOne({ where: { warehouse }, fields: ['id'] })) return;
      await deleteEach(ctx.api.object('erp_stock_balance'), { warehouse, on_hand: 0 });
    `,
    capabilities: ['api.read', 'api.write'],
    timeoutMs: 30_000,
  },
});
