import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { SEARCH_TEXT } from '../posting/order-line-pickers.js';

/** Confirm writes the text that an order line is found by. A line that is confirmed already when it is saved, as those of the demo company are, gets it here. */
const searchTextOnLine = (object: 'erp_sales_order' | 'erp_purchase_order') =>
  defineHook({
    name: `${object}_line_search_text`,
    label: 'A confirmed line is found by its order and its item',
    object: `${object}_line`,
    events: ['beforeInsert'],
    condition: P`record.confirmed == true && isBlank(record.search_text)`,
    runAs: 'system',
    body: {
      language: 'js',
      source: `${SEARCH_TEXT}
        const order = await ctx.api.object('${object}').findOne({ where: { id: ctx.input.${object.slice(4)} }, fields: ['id', 'order_number'] });
        const item = await ctx.api.object('erp_item').findOne({ where: { id: ctx.input.item }, fields: ['id', 'code', 'name'] });
        if (order && item) ctx.input.search_text = searchTextOf(order.order_number, item); // the platform refuses the line otherwise
      `,
      capabilities: ['api.read'],
      timeoutMs: 5_000,
    },
  });
export const SearchTextOfSalesOrderLine = searchTextOnLine('erp_sales_order');
export const SearchTextOfPurchaseOrderLine = searchTextOnLine('erp_purchase_order');
