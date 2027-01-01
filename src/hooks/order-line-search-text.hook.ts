import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { searchTextOfBlanketPurchaseLine, searchTextOfBlanketSalesLine, searchTextOfPurchaseLine, searchTextOfRequestLine, searchTextOfSalesLine } from '../logic/orders/search-text.js';

/** Confirm writes the text that an order line is found by. A line that is confirmed already when it is saved, as those of the demo company are, gets it here. */
const searchTextOnLine = (
  object: 'erp_sales_order' | 'erp_purchase_order' | 'erp_blanket_sales_order' | 'erp_blanket_purchase_order',
  handler: typeof searchTextOfSalesLine | typeof searchTextOfPurchaseLine | typeof searchTextOfBlanketSalesLine | typeof searchTextOfBlanketPurchaseLine,
) =>
  defineHook({
    name: `${object}_line_search_text`,
    label: 'A confirmed line is found by its order and its item',
    object: `${object}_line`,
    events: ['beforeInsert'],
    condition: P`record.confirmed == true && isBlank(record.search_text)`,
    runAs: 'system',
    handler,
    capabilities: ['api.read'],
    timeoutMs: 5_000,
  });
export const SearchTextOfSalesOrderLine = searchTextOnLine('erp_sales_order', searchTextOfSalesLine);
export const SearchTextOfPurchaseOrderLine = searchTextOnLine('erp_purchase_order', searchTextOfPurchaseLine);
export const SearchTextOfBlanketSalesOrderLine = searchTextOnLine('erp_blanket_sales_order', searchTextOfBlanketSalesLine);
export const SearchTextOfBlanketPurchaseOrderLine = searchTextOnLine('erp_blanket_purchase_order', searchTextOfBlanketPurchaseLine);

/** The same for a line that is submitted already when it is saved. Only such a line has a quantity in base units. */
export const SearchTextOfPurchaseRequestLine = defineHook({
  name: 'erp_purchase_request_line_search_text',
  label: 'A submitted line is found by its request and its item',
  object: 'erp_purchase_request_line',
  events: ['beforeInsert'],
  condition: P`record.base_quantity != null && isBlank(record.search_text)`,
  runAs: 'system',
  handler: searchTextOfRequestLine,
  capabilities: ['api.read'],
  timeoutMs: 5_000,
});
