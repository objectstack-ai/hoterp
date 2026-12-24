import { defineAction } from '@objectstack/spec/ui';
import { BEYOND_STOCK } from '../posting/beyond-stock.js';
import { POSTING_REFUSALS, postingBody } from '../posting/posting.js';
import { refusals } from '../posting/refusals.js';

/**
 * The list of rule 42 of docs/stages/02/design.md: where more is reserved than can be used, and the orders that hold it, those that are served first
 * at the front. It is worked out when the button is pressed. A person then decides whose reservation to release.
 */
const LIST = `
const places = await beyondStock((await dayWhereTheCompanyIs())(new Date()), where);
const holding = [];
for (const some of inChunks(places, 100)) {
  for (let last = ''; ;) {
    const lines = await ctx.api.object('erp_sales_order_line').find({
      where: { id: { $gt: last }, item: { $in: some.map((place) => place.item) }, warehouse: { $in: some.map((place) => place.warehouse) }, reserved_quantity: { $gt: 0 } },
      fields: ['id', 'line_number', 'sales_order', 'promised_on', 'item', 'warehouse'], orderBy: [{ field: 'id', order: 'asc' }], limit: 1000,
    });
    holding.push(...lines);
    if (lines.length < 1000) break;
    last = lines[lines.length - 1].id;
  }
}
const orders = new Map();
for (const line of await inTurn(holding)) orders.set(placeOf(line), (orders.get(placeOf(line)) || new Set()).add(line.order_number));
const names = await namesOf(places);
const beyond = places.map((place, i) => {
  const { item, warehouse, decimals } = names[i];
  return { item, warehouse, usable: inDecimals(place.usable, decimals), reserved: inDecimals(place.reserved, decimals), orders: [...(orders.get(placeOf(place)) || [])] };
});
const inOrder = (one, other) => (one < other ? -1 : one > other ? 1 : 0);
return { beyond: beyond.sort((a, b) => inOrder(a.item, b.item) || inOrder(a.warehouse, b.warehouse)) };
`;

/** An action body has the system's rights, so it checks for the caller. `where` is which lines of orders it looks at. */
const list = (hidden: string, where: string) => postingBody(`${BEYOND_STOCK}
if (!ctx.user || ${hidden}) throw { code: 'DOCUMENT_NOT_FOUND' };
if (!callerMay('erp_see_free_stock')) throw { code: 'NOT_ALLOWED' };
const where = ${where};
${LIST}`);

const shown = {
  label: 'Reserved beyond Stock',
  icon: 'triangle-alert',
  type: 'script' as const,
  requiredPermissions: ['erp_see_free_stock'],
  description: 'Shows where more is reserved than there is usable stock, and which orders hold it.',
  resultDialog: {
    title: 'Reserved beyond Stock',
    description: 'Where more is reserved than can be used. Decide which order waits, and press Release on it. When nothing is listed, there is enough for every reservation.',
    acknowledge: 'Close',
    fields: [{
      path: 'beyond',
      format: 'table' as const,
      columns: [
        { path: 'item', label: 'Item' },
        { path: 'warehouse', label: 'Warehouse' },
        { path: 'usable', label: 'Usable' },
        { path: 'reserved', label: 'Reserved' },
        { path: 'orders', label: 'Orders', format: 'code-list' as const },
      ],
    }],
  },
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', ...POSTING_REFUSALS),
};

/** On the list *Reserved*: every item. */
export const ReservedBeyondStock = defineAction({
  ...shown,
  name: 'erp_reserved_beyond_stock',
  objectName: 'erp_sales_order_line',
  locations: ['list'],
  body: list('false', '{}'),
});

/** On an item: that one, in every warehouse. */
export const ItemReservedBeyondStock = defineAction({
  ...shown,
  name: 'erp_item_reserved_beyond_stock',
  objectName: 'erp_item',
  locations: ['record'],
  order: 5, // after Stock by Warehouse, which is asked for more often
  body: list('!ctx.record || ctx.recordLoadDenied', '{ item: ctx.recordId }'),
});
