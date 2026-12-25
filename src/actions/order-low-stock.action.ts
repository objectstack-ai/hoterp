import { defineAction } from '@objectstack/spec/ui';
import { DAYS } from '../posting/days.js';
import { DRAFT_ORDERS } from '../posting/draft-orders.js';
import { LISTED, LOW_LEVELS } from '../posting/low-levels.js';
import { PRICING } from '../posting/pricing.js';
import { PROJECTED } from '../posting/projected.js';
import { QUANTITIES } from '../posting/quantities.js';
import { REFUSE_ALL, refusals } from '../posting/refusals.js';
import { READING } from '../posting/requests.js';
import { SUMS_BY_PLACE } from '../posting/reserved.js';
import { TICKED, TICKED_ROWS } from './ticked.js';

/** Rule 47 on reorder levels: draft purchase orders for what is low now, one for each supplier. */
const ORDER = `${TICKED}
if (!ctx.user || !ticked.length) throw { code: 'DOCUMENT_NOT_FOUND' };
if (!(ctx.user.systemPermissions ?? []).includes('erp_keep_purchase_orders')) throw { code: 'NOT_ALLOWED' };
const today = dayOf(new Date());

return ctx.api.transaction(async () => {
  const levels = await lowLevels(ticked, today);
  const chosen = await chosenSupplier(input.supplier, levels[0].level.organization_id);
  const suppliers = chosen ? new Map([[chosen.id, chosen]]) : await byId('erp_supplier', levels.map(({ item }) => item.preferred_supplier));
  const [planned, notLow, onDrafts, noSupplier] = [[], [], [], []];
  const bySupplier = new Map();
  for (const { level, item, place, planned: by_need, quantity, drafts } of levels) {
    const supplier = chosen ? chosen.id : item.preferred_supplier;
    if (by_need) planned.push(place);
    else if (quantity === null) notLow.push(place);
    else if (quantity <= 0) onDrafts.push({ ...place, drafts });
    else if (!isActive(suppliers.get(supplier))) noSupplier.push(place);
    else bySupplier.set(supplier, [...(bySupplier.get(supplier) ?? []), {
      item: level.item, warehouse: level.warehouse, quantity: fromWhole(quantity), unit: item.base_unit, base_unit: item.base_unit, base_units_per_unit: 1,
    }]);
  }
  if (!bySupplier.size) {
    const found = [];
    if (planned.length) found.push({ reason: 'planned', params: { items: named(planned) } });
    if (notLow.length) found.push({ reason: 'not_low', params: { items: named(notLow) } });
    if (onDrafts.length) found.push({ reason: 'drafts', params: { items: named(onDrafts), drafts: allDrafts(onDrafts) } });
    if (noSupplier.length) found.push({ reason: 'no_supplier', params: { items: named(noSupplier) } });
    refuseAll('NOTHING_TO_ORDER', found, {}, null);
  }
  return {
    made: await makeOrders(bySupplier, suppliers),
    on_drafts: onDrafts.length ? onDrafts.map(({ drafts, ...place }) => ({ ...place, drafts: drafts.join(', ') })) : undefined,
    no_supplier: named(noSupplier),
    not_low: named(notLow),
    planned: named(planned),
  };
}, { require: true });
`;

/** Runs once for all ticked levels: the views of the reorder levels name it (`bulkActionDefs`). */
export const OrderLowStock = defineAction({
  name: 'erp_order_low_stock',
  label: 'Order',
  objectName: 'erp_reorder_level',
  icon: 'shopping-cart',
  type: 'script',
  ...TICKED_ROWS,
  requiredPermissions: ['erp_keep_purchase_orders'],
  description: 'Makes draft purchase orders for what is low now, one for each supplier. What drafts already ask for is not ordered again.',
  submitText: 'Order',
  params: [
    { name: 'supplier', label: 'Supplier', type: 'lookup', reference: 'erp_supplier', helpText: 'Leave empty to order each item from its preferred supplier.' },
  ],
  // A dialog and no message: 19.0.0 shows no message of an action that runs once for several ticked rows. A part that is not in the answer is not shown.
  resultDialog: {
    title: 'Draft Purchase Orders',
    description: 'Check them under Purchase Orders, then confirm them.',
    acknowledge: 'Close',
    fields: [
      { path: 'made', format: 'table', columns: [{ path: 'order', label: 'Order' }, { path: 'supplier', label: 'Supplier' }, { path: 'lines', label: 'Lines' }] },
      {
        path: 'on_drafts',
        label: 'Not Ordered Again: Drafts Already Ask for It',
        format: 'table',
        columns: [{ path: 'item', label: 'Item' }, { path: 'warehouse', label: 'Warehouse' }, { path: 'drafts', label: 'Drafts' }],
      },
      { path: 'no_supplier', label: 'Not Ordered: No Active Preferred Supplier', format: 'text' },
      { path: 'not_low', label: 'Not Ordered: Not Low', format: 'text' },
      { path: 'planned', label: 'Not Ordered: Planned by Need. See Suggestions to Order', format: 'text' },
    ],
  },
  refreshAfter: true,
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'DOCUMENT_BUSY', 'NOTHING_TO_ORDER'),
  body: {
    language: 'js',
    source: QUANTITIES + DAYS + REFUSE_ALL + READING + SUMS_BY_PLACE + PROJECTED + LOW_LEVELS + LISTED + PRICING + DRAFT_ORDERS + ORDER,
    capabilities: ['api.read', 'api.write', 'api.transaction'],
    timeoutMs: 30_000,
  },
});
