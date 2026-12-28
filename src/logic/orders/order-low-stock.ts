import type { ActionContext } from '@objectstack/spec/ui';
import { dayOf } from '../days.js';
import { mayPressOn, tickedOf, type Ticked } from '../pressed.js';
import { fromWhole } from '../quantities.js';
import { byId } from '../records.js';
import { refuseAll, type Finding } from '../refusals.js';
import { allDrafts, lowLevels, named, partlyOnDrafts, withDrafts } from '../stock/low-levels.js';
import { chosenSupplier, isActive, makeOrders, type LineToOrder } from './draft-orders.js';

interface Chosen extends Ticked {
  supplier?: string | null;
}
/** *Order* on ticked reorder levels, rule 47: draft purchase orders for what is low now, one for each supplier. */
export const orderLowStock = async (input: Chosen, ctx: ActionContext<'erp_reorder_level', unknown>) => {
  const ticked = tickedOf(input, ctx);
  mayPressOn(ctx, ticked, 'erp_keep_purchase_orders');
  const today = dayOf(ctx, new Date());
  return ctx.api.transaction(async () => {
    const levels = await lowLevels(ctx, ticked, today);
    const chosen = await chosenSupplier(ctx, input.supplier, levels[0].level.organization_id);
    const suppliers = chosen ? new Map([[chosen.id, chosen]]) : await byId(ctx, 'erp_supplier', levels.map(({ item }) => item.preferred_supplier));
    type AtPlace = (typeof levels)[number]['place'];
    const [planned, notLow]: AtPlace[][] = [[], []];
    const [onDrafts, noSupplier]: (AtPlace & { drafts: string[] })[][] = [[], []];
    const ordered: typeof levels = [];
    const bySupplier = new Map<string, LineToOrder[]>();
    for (const one of levels) {
      const { level, item, place, planned: by_need, quantity, drafts } = one;
      const supplier = chosen ? chosen.id : item.preferred_supplier;
      if (by_need) planned.push(place);
      else if (quantity === null) notLow.push(place);
      else if (quantity <= 0) onDrafts.push({ ...place, drafts });
      else if (!supplier || !isActive(suppliers.get(supplier))) noSupplier.push({ ...place, drafts });
      else {
        ordered.push(one);
        bySupplier.set(supplier, [...(bySupplier.get(supplier) ?? []), {
          item: level.item, warehouse: level.warehouse, quantity: fromWhole(quantity), unit: item.base_unit, base_unit: item.base_unit, base_units_per_unit: 1,
        }]);
      }
    }
    const besides = noSupplier.filter(({ drafts }) => drafts.length);
    if (!bySupplier.size) {
      const found: Finding[] = [];
      if (planned.length) found.push({ reason: 'planned', params: { items: named(planned)! } });
      if (notLow.length) found.push({ reason: 'not_low', params: { items: named(notLow)! } });
      if (onDrafts.length) found.push({ reason: 'drafts', params: { items: named(onDrafts)!, drafts: allDrafts(onDrafts) } });
      if (noSupplier.length) found.push({ reason: 'no_supplier', params: { items: named(noSupplier)! } });
      if (besides.length) found.push({ reason: 'part_on_drafts', params: { items: named(besides)!, drafts: allDrafts(besides) } });
      refuseAll('NOTHING_TO_ORDER', found, {}, null);
    }
    return makeOrders(ctx, bySupplier, suppliers, {
      on_drafts: withDrafts(onDrafts),
      partly: partlyOnDrafts(ordered),
      no_supplier: named(noSupplier),
      not_low: named(notLow),
      planned: named(planned),
      part_on_drafts: withDrafts(besides),
    });
  }, { require: true });
};
