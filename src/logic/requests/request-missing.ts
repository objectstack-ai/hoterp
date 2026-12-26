import type { ActionContext } from '@objectstack/spec/ui';
import type { Ctx } from '../context.js';
import { pressedBy } from '../pressed.js';
import { needsOfSalesOrder, needsOfWorkOrder } from '../production/missing.js';
import { activeBills } from '../production/orders-to-make.js';
import { fromWhole } from '../quantities.js';
import { refuseAll, type Finding } from '../refusals.js';
import { listed } from '../stock/low-levels.js';
import { makeRequests } from './requests.js';

/** *Request What Is Missing*, for a caller with this capability. On a work order the answer names what could be made instead (rule 128 of stage 4). */

type Needs = Awaited<ReturnType<typeof needsOfSalesOrder | typeof needsOfWorkOrder>>;

const requestMissing = async (ctx: ActionContext<'erp_sales_order' | 'erp_work_order', unknown>, capability: string, needsOf: (ctx: Ctx, id: string) => Promise<Needs>) => {
  pressedBy(ctx, capability);
  return ctx.api.transaction(async () => {
    const { order, items, link, missing, covered, toPutRight, draftsBeside, planned } = await needsOf(ctx, ctx.recordId);
    const document = order.order_number!;
    if (!missing.length) {
      const found: Finding[] = [];
      if (covered.length) found.push({ reason: 'covered', params: { document, drafts: listed(covered) } });
      if (toPutRight.length) found.push({ reason: 'put_right', params: { drafts: listed(toPutRight) } });
      if (planned.length) found.push({ reason: 'missing_planned', params: { document, items: listed(planned) } });
      refuseAll('NOTHING_TO_REQUEST', found.length ? found : [{ reason: 'nothing_missing', params: { document } }]);
    }
    const partly = await draftsBeside(missing);
    const [{ id: request, request: number, lines: count }] = await makeRequests(ctx, missing.map(({ id, item, warehouse, quantity, on }) => {
      const { base_unit } = items.get(item)!;
      return { item, warehouse, quantity: fromWhole(quantity), unit: base_unit, base_unit, needed_by: on, [link]: id };
    }));
    const bills = link === 'work_order_material' ? await activeBills(ctx, missing.map(({ item }) => item)) : new Map<string, unknown>();
    const can_be_made = [...bills.keys()].map((item) => items.get(item)!.code).sort();
    const outcome = [...(can_be_made.length ? ['can_be_made'] : []), ...(planned.length ? ['planned'] : []), ...(covered.length ? ['drafts'] : []), ...(partly.length ? ['partly'] : [])].join('_and_');
    return { id: request, request: number, lines: count, ...(outcome ? { outcome, can_be_made: listed(can_be_made), planned: listed(planned), drafts: listed(covered), partly: listed(partly) } : {}) };
  }, { require: true });
};

export const requestMissingOfSalesOrder = (_input: unknown, ctx: ActionContext<'erp_sales_order', unknown>) => requestMissing(ctx, 'erp_keep_sales_orders', needsOfSalesOrder);
export const requestMissingOfWorkOrder = (_input: unknown, ctx: ActionContext<'erp_work_order', unknown>) => requestMissing(ctx, 'erp_keep_work_orders', needsOfWorkOrder);
