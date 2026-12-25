import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { POSTING_REFUSALS, postingBody } from '../posting/posting.js';
import { refusals } from '../posting/refusals.js';
import { WHAT_IS_THERE } from '../production/what-is-there.js';

/**
 * What is still needed, what is there for it and what is short (docs/stages/04/design.md, *Words used here* and *Screens*). Both lists are worked out when the
 * button is pressed and shown as a table (`resultDialog`), because no page can work out a list in 19.0.0. They write and hold nothing: when goods move in the
 * same instant, two columns can be a moment apart.
 *
 * An action body has the system's rights, so each checks for the caller.
 */
const CHECK = `${WHAT_IS_THERE}
if (!ctx.user || !ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };
if (!callerMay('erp_see_short_materials')) throw { code: 'NOT_ALLOWED' };
const order = await ctx.api.object('erp_work_order').findOne({ where: { id: ctx.recordId } });
if (!order) throw { code: 'DOCUMENT_NOT_FOUND' };
const materials = await ctx.api.object('erp_work_order_material').find({ where: { work_order: order.id }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 500 });
// Nothing is needed yet for an order that was never released: it is asked what it would need.
const needs = materials.map((material) => ({
  item: material.item, warehouse: material.warehouse || order.material_warehouse || null,
  needed: whole((order.first_released_at ? material.still_needed_quantity : material.planned_quantity) || 0), own: whole(material.reserved_quantity || 0),
}));
const items = await byId('erp_item', needs.map(({ item }) => item), ['code', 'decimals']);
const warehouses = await byId('erp_warehouse', needs.map(({ warehouse }) => warehouse), ['code']);
return {
  materials: (await withSetAside(await thereFor(needs, dayOf(new Date())))).map(({ item, warehouse, ...counts }) => {
    const { code, decimals } = items.get(item);
    const [needed, there, short, waiting, held] = [counts.needed, counts.there, counts.short, counts.waiting, counts.held].map((count) => inDecimals(count, Number(decimals)));
    return { item: code, needed, there, short, waiting, held, warehouse: warehouse ? warehouses.get(warehouse).code : '' };
  }),
};
`;

/** Over all released orders, by item and warehouse: only what is short, with the orders that need it. */
const SHORT = `${WHAT_IS_THERE}
if (!ctx.user) throw { code: 'DOCUMENT_NOT_FOUND' };
if (!callerMay('erp_see_short_materials')) throw { code: 'NOT_ALLOWED' };
const organization_id = ctx.user.organizationId ?? ctx.session?.organizationId;
const open = { still_needed_quantity: { $gt: 0 }, work_order: { status: 'released', ...(organization_id ? { organization_id } : {}) } };
const Material = ctx.api.object('erp_work_order_material');
const sums = await Material.aggregate({
  where: open, groupBy: ['item', 'warehouse', 'base_unit'], // the platform adds no quantities without the unit
  aggregations: [{ function: 'sum', field: 'still_needed_quantity', alias: 'sum' }, { function: 'sum', field: 'reserved_quantity', alias: 'reserved' }],
});
const needs = sums.map(({ item, warehouse, sum, reserved }) => ({ item, warehouse, needed: whole(sum), own: whole(reserved || 0) }));
const shorts = await withSetAside((await thereFor(needs, dayOf(new Date()))).filter(({ short }) => short));

const orders = new Map();
for (const some of inChunks(shorts, 100)) {
  for (let last = ''; ;) {
    const materials = await Material.find({
      where: { ...open, id: { $gt: last }, item: { $in: some.map(({ item }) => item) }, warehouse: { $in: some.map(({ warehouse }) => warehouse) } },
      fields: ['id', 'item', 'warehouse', 'work_order'], orderBy: [{ field: 'id', order: 'asc' }], limit: 1000,
    });
    for (const material of materials) orders.set(placeOf(material), (orders.get(placeOf(material)) || new Set()).add(material.work_order));
    if (materials.length < 1000) break;
    last = materials[materials.length - 1].id;
  }
}
const heads = await byId('erp_work_order', [...new Set([...orders.values()].flatMap((ids) => [...ids]))], ['order_number', 'due_on']);
const inOrder = (one, other) => (one < other ? -1 : one > other ? 1 : 0);
/** The earliest due date first, and an order without one last. */
const byDate = (one, other) => inOrder(one.due_on ? String(one.due_on) : '~', other.due_on ? String(other.due_on) : '~') || inOrder(one.order_number, other.order_number);
const names = await namesOf(shorts);
return {
  materials: shorts.map((place, i) => {
    const { item, warehouse, decimals } = names[i];
    const [needed, there, short, waiting, held] = [place.needed, place.there, place.short, place.waiting, place.held].map((count) => inDecimals(count, decimals));
    const numbers = [...(orders.get(placeOf(place)) || [])].map((id) => heads.get(id)).sort(byDate).map(({ order_number }) => order_number);
    return { item, needed, there, short, waiting, held, warehouse, orders: [...numbers.slice(0, 5), ...(numbers.length > 5 ? ['…'] : [])] };
  }).sort((one, other) => inOrder(one.item, other.item) || inOrder(one.warehouse, other.warehouse)),
};
`;

// A phone shows the first of them.
const columns = [
  { path: 'item', label: 'Material' },
  { path: 'needed', label: 'Still Needed' },
  { path: 'there', label: 'There for It' },
  { path: 'short', label: 'Short' },
  { path: 'waiting', label: 'Waiting' },
  { path: 'held', label: 'Held' },
  { path: 'warehouse', label: 'Warehouse' },
];
const shown = {
  objectName: 'erp_work_order',
  type: 'script' as const,
  requiredPermissions: ['erp_see_short_materials'],
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', ...POSTING_REFUSALS),
};

export const CheckMaterials = defineAction({
  ...shown,
  name: 'erp_check_materials',
  label: 'Check Materials',
  icon: 'list-checks',
  order: 8,
  locations: ['record'],
  visible: P`record.status in ['draft', 'released']`,
  description: 'Shows for each material what is still needed, what is there for it and what is short.',
  resultDialog: {
    title: 'Materials',
    description:
      'In the base unit of each material. What is reserved for other orders is not there for this one. Waiting is what waits for inspection in that warehouse, and Held what is not OK there: neither is there for the order yet. For an order that was never released, it is what the order would need.',
    acknowledge: 'Close',
    fields: [{ path: 'materials', format: 'table', columns }],
  },
  body: postingBody(CHECK),
});

export const ShortMaterials = defineAction({
  ...shown,
  name: 'erp_short_materials',
  label: 'Short Materials',
  icon: 'triangle-alert',
  locations: ['list'],
  description: 'Shows which materials are short over all released work orders, by item and warehouse.',
  resultDialog: {
    title: 'Short Materials',
    description:
      'What all released work orders together still need beyond what is there, in the base unit of each material. Waiting is what waits for inspection in that warehouse, and Held what is not OK there. The work order that is due first comes first. When nothing is listed, there is enough for all of them.',
    acknowledge: 'Close',
    fields: [{ path: 'materials', format: 'table', columns: [...columns, { path: 'orders', label: 'Work Orders', format: 'code-list' }] }],
  },
  body: postingBody(SHORT),
});
