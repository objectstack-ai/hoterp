import type { ActionContext } from '@objectstack/spec/ui';
import type { Ctx } from '../context.js';
import { dayOf } from '../days.js';
import { mayPressOn, pressedBy, tickedOf, type Ticked } from '../pressed.js';
import { fromWhole } from '../quantities.js';
import { refuseAll, type Finding } from '../refusals.js';
import { allDrafts, listed, lowLevels, named, partlyOnDrafts, withDrafts } from '../stock/low-levels.js';
import { needsOfSalesOrder, needsOfWorkOrder } from './missing.js';
import { activeBills, makeWorkOrders } from './orders-to-make.js';

const CAPABILITY = 'erp_keep_work_orders';

/** *Make* on ticked reorder levels. The levels are held, so of two who press at once the second finds the drafts of the first. */
export const makeLowStock = async (input: Ticked, ctx: ActionContext<'erp_reorder_level', unknown>) => {
  const ticked = tickedOf(input, ctx);
  mayPressOn(ctx, ticked, CAPABILITY);
  const today = dayOf(ctx, new Date());
  return ctx.api.transaction(async () => {
    const levels = await lowLevels(ctx, ticked, today);
    const bills = await activeBills(ctx, levels.map(({ item }) => item.id));
    const of = (some: typeof levels) => some.map(({ place, drafts }) => ({ ...place, drafts }));
    const planned = of(levels.filter(({ planned }) => planned));
    const notLow = of(levels.filter(({ planned, quantity }) => !planned && quantity === null));
    const onDrafts = of(levels.filter(({ quantity }) => quantity !== null && quantity <= 0));
    const noBill = of(levels.filter(({ item, quantity }) => quantity! > 0 && !bills.has(item.id)));
    const wanted = levels.filter(({ item, quantity }) => quantity! > 0 && bills.has(item.id));
    const besides = noBill.filter(({ drafts }) => drafts.length);
    if (!wanted.length) {
      const found: Finding[] = [];
      if (planned.length) found.push({ reason: 'planned', params: { items: named(planned)! } });
      if (notLow.length) found.push({ reason: 'not_low', params: { items: named(notLow)! } });
      if (onDrafts.length) found.push({ reason: 'drafts', params: { items: named(onDrafts)!, drafts: allDrafts(onDrafts) } });
      if (noBill.length) found.push({ reason: 'no_bill', params: { items: named(noBill)! } });
      if (besides.length) found.push({ reason: 'part_on_drafts', params: { items: named(besides)!, drafts: allDrafts(besides) } });
      refuseAll('NOTHING_TO_MAKE', found, {}, null);
    }
    const made = await makeWorkOrders(ctx, wanted.map(({ item, level, quantity }) => ({ item, warehouse: level.warehouse, quantity: quantity! })), bills);
    return {
      made: made.map(({ order, item, quantity }) => ({ order, item, quantity })),
      on_drafts: withDrafts(onDrafts),
      partly: partlyOnDrafts(wanted),
      no_bill: named(noBill),
      not_low: named(notLow),
      planned: named(planned),
      part_on_drafts: withDrafts(besides),
    };
  }, { require: true });
};

type Needs = Awaited<ReturnType<typeof needsOfSalesOrder | typeof needsOfWorkOrder>>;

/** *Make What Is Missing*. The order is held while this runs: src/logic/production/missing.ts. */
const makeMissing = async (ctx: ActionContext<'erp_sales_order' | 'erp_work_order', unknown>, needsOf: (ctx: Ctx, id: string) => Promise<Needs>) => {
  pressedBy(ctx, CAPABILITY);
  return ctx.api.transaction(async () => {
    const { order, items, link, missing, covered, toPutRight, draftsBeside, planned } = await needsOf(ctx, ctx.recordId);
    const document = order.order_number!;
    const bills = await activeBills(ctx, missing.map(({ item }) => item));
    const withoutBill = missing.filter(({ item }) => !bills.has(item));
    const besides = await draftsBeside(withoutBill);
    const bought = withoutBill.map(({ item, quantity }) => items.get(item)!.code + ' ' + fromWhole(quantity));
    const wanted = missing.filter(({ item }) => bills.has(item));
    const partly = await draftsBeside(wanted);
    if (!wanted.length) {
      const found: Finding[] = [];
      if (covered.length) found.push({ reason: 'covered', params: { document, drafts: listed(covered) } });
      if (toPutRight.length) found.push({ reason: 'put_right', params: { drafts: listed(toPutRight) } });
      if (bought.length) found.push({ reason: 'bought', params: { document, items: listed(bought) } });
      if (besides.length) found.push({ reason: 'bought_in_part', params: { drafts: listed(besides) } });
      if (planned.length) found.push({ reason: 'planned', params: { items: listed(planned) } });
      refuseAll('NOTHING_TO_MAKE', found.length ? found : [{ reason: 'nothing_missing', params: { document } }]);
    }
    const made = await makeWorkOrders(ctx, wanted.map(({ id, item, warehouse, quantity, on }) => ({ item: items.get(item)!, warehouse, quantity, more: { due_on: on, [link]: id } })), bills);
    return {
      made: made.map(({ order, item, quantity }) => ({ order, item, quantity })),
      drafts: covered.length ? listed(covered) : undefined,
      partly: partly.length ? listed(partly) : undefined,
      bought: bought.length ? listed(bought) : undefined,
      bought_in_part: besides.length ? listed(besides) : undefined,
      planned: planned.length ? listed(planned) : undefined,
    };
  }, { require: true });
};

export const makeMissingOfSalesOrder = (_input: unknown, ctx: ActionContext<'erp_sales_order', unknown>) => makeMissing(ctx, needsOfSalesOrder);
export const makeMissingOfWorkOrder = (_input: unknown, ctx: ActionContext<'erp_work_order', unknown>) => makeMissing(ctx, needsOfWorkOrder);
