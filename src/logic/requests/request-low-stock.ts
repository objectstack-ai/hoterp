import type { ActionContext } from '@objectstack/spec/ui';
import { dayOf } from '../days.js';
import { refuseNoneTicked, tickedOf, type Ticked } from '../pressed.js';
import { fromWhole } from '../quantities.js';
import { refuseAll, type Finding } from '../refusals.js';
import { allDrafts, lowLevels, named } from '../stock/low-levels.js';
import { makeRequests } from './requests.js';

/** *Request* on ticked reorder levels. Rule 49 of docs/stages/02/design.md: draft requests for whoever presses. Whoever reads what they start from may, because everybody writes requests. */
export const requestLowStock = async (input: Ticked, ctx: ActionContext<'erp_reorder_level', unknown>) => {
  const ticked = tickedOf(input, ctx);
  refuseNoneTicked(ctx, ticked);
  const today = dayOf(ctx, new Date());
  return ctx.api.transaction(async () => {
    const levels = await lowLevels(ctx, ticked, today);
    const wanted = levels.filter(({ quantity }) => quantity! > 0);
    const planned = levels.filter(({ planned }) => planned).map(({ place }) => place);
    const notLow = levels.filter(({ planned, quantity }) => !planned && quantity === null).map(({ place }) => place);
    const onDrafts = levels.filter(({ quantity }) => quantity !== null && quantity <= 0).map(({ place, drafts }) => ({ ...place, drafts }));
    if (!wanted.length) {
      const found: Finding[] = [];
      if (planned.length) found.push({ reason: 'planned', params: { items: named(planned)! } });
      if (notLow.length) found.push({ reason: 'not_low', params: { items: named(notLow)! } });
      if (onDrafts.length) found.push({ reason: 'drafts', params: { items: named(onDrafts)!, drafts: allDrafts(onDrafts) } });
      refuseAll('NOTHING_TO_REQUEST', found, {}, null);
    }
    const made = await makeRequests(ctx, wanted.map(({ item, level, quantity }) => (
      { item: item.id, warehouse: level.warehouse, quantity: fromWhole(quantity!), unit: item.base_unit, base_unit: item.base_unit })));
    return {
      made: made.map(({ request, lines }) => ({ request, lines })),
      on_drafts: onDrafts.length ? onDrafts.map(({ drafts, ...place }) => ({ ...place, drafts: drafts.join(', ') })) : undefined,
      not_low: named(notLow),
      planned: named(planned),
    };
  }, { require: true });
};
