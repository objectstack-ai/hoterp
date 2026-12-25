import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { DAYS } from '../posting/days.js';
import { PROJECTED } from '../posting/projected.js';
import { QUANTITIES } from '../posting/quantities.js';
import { refusals } from '../posting/refusals.js';
import { SUMS_BY_PLACE } from '../posting/reserved.js';

/**
 * How much of an item is on hand, waiting, held, usable, reserved, free, on order and projected in each warehouse (docs/stages/02/design.md, *Words used here* and rule 48), how
 * much of what is reserved is for work orders, and what is being made (docs/stages/04/design.md, rules 124 and 127).
 * It is worked out when the button is pressed and shown as a table, because no page can work out a list in 19.0.0 (docs/stages/02/trials.md).
 *
 * An active warehouse is listed also when it has nothing, so that nobody wonders whether it was looked at; an inactive one only when it still has something.
 * It writes and holds nothing: when goods move in the same instant, two columns can be a moment apart.
 */
const STOCK = `${QUANTITIES}${DAYS}
const inChunks = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
${SUMS_BY_PLACE}${PROJECTED}
if (!ctx.user || !ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };
if (!(ctx.user.systemPermissions ?? []).includes('erp_see_free_stock')) throw { code: 'NOT_ALLOWED' };
const item = await ctx.api.object('erp_item').findOne({ where: { id: ctx.recordId } });
if (!item) throw { code: 'DOCUMENT_NOT_FOUND' };
if (item.kind === 'service') throw { code: 'SERVICE_NOT_IN_STOCK', params: { item: item.code } };

// The body has the system's rights, so it keeps to the organization of the item by itself.
const warehouses = (await ctx.api.object('erp_warehouse').find({ limit: 5000 })).filter(({ organization_id }) => organization_id === item.organization_id);
const places = warehouses.map(({ id }) => ({ item: item.id, warehouse: id }));
const reserved = await reservedIn(places);
const forWorkOrders = await sumByPlace('erp_work_order_material', 'reserved_quantity', 'base_unit', places, { reserved_quantity: { $gt: 0 } });
const onOrder = await sumByPlace('erp_purchase_order_line', 'open_quantity', 'base_unit', places, { open_quantity: { $gt: 0 } });
const there = await sumsByPlace('erp_stock_balance', ['on_hand', 'waiting', 'held'], 'unit', places, { on_hand: { $gt: 0 } });
const orders = await projectedIn(places, dayOf(new Date()));

const rows = [];
for (const { id, code, active } of warehouses.sort((a, b) => (a.code < b.code ? -1 : 1))) {
  const place = placeOf({ item: item.id, warehouse: id });
  const { usable, making, projected } = orders.get(place);
  const [on_hand, waiting, held] = there.get(place) ?? [0, 0, 0];
  const promised = reserved.get(place) ?? 0;
  const counts = {
    on_hand, waiting, held, usable, reserved: promised, for_work_orders: forWorkOrders.get(place) ?? 0, free: usable - promised, on_order: onOrder.get(place) ?? 0, being_made: making, projected,
  };
  if (active === false && !Object.values(counts).some(Boolean)) continue;
  rows.push({ warehouse: code, ...Object.fromEntries(Object.entries(counts).map(([name, count]) => [name, fromWhole(count)])) });
}
return { stock: rows };
`;

export const StockByWarehouse = defineAction({
  name: 'erp_stock_by_warehouse',
  label: 'Stock by Warehouse',
  objectName: 'erp_item',
  icon: 'warehouse',
  type: 'script',
  locations: ['record'],
  requiredPermissions: ['erp_see_free_stock'],
  visible: P`record.kind != 'service'`,
  description: 'Shows for each warehouse what is on hand, reserved, free, on order and being made.',
  resultDialog: {
    title: 'Stock by Warehouse',
    description:
      'In the base unit of the item. Usable leaves out what waits for inspection, what is held, and batches that have expired or are blocked, and free is usable less reserved. Projected is what is usable or waits for inspection, once everything on order has come, every released work order is done and everything customers have ordered is delivered.',
    acknowledge: 'Close',
    fields: [
      {
        path: 'stock',
        label: 'Warehouses',
        format: 'table',
        columns: [
          { path: 'warehouse', label: 'Warehouse' },
          { path: 'on_hand', label: 'On hand' },
          { path: 'usable', label: 'Usable' },
          { path: 'reserved', label: 'Reserved' },
          { path: 'free', label: 'Free' },
          { path: 'on_order', label: 'On order' },
          { path: 'being_made', label: 'Being made' },
          { path: 'projected', label: 'Projected' },
          // What is part of another column comes last, so that Projected is seen without scrolling.
          { path: 'for_work_orders', label: 'For work orders' },
          { path: 'waiting', label: 'Waiting' },
          { path: 'held', label: 'Held' },
        ],
      },
    ],
  },
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'SERVICE_NOT_IN_STOCK'),
  body: { language: 'js', source: STOCK, capabilities: ['api.read'], timeoutMs: 30_000 },
});
