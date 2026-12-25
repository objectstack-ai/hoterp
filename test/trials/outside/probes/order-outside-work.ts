import type { ActionContext } from '@objectstack/spec/ui';
import type { Row } from '../../../../src/logic/context';
import { mayPressOn, tickedOf, type Ticked } from '../../../../src/logic/pressed';
import { takeWorkOrder } from '../../../../src/logic/production/work-orders';
import { fromWhole, whole } from '../../../../src/logic/quantities';
import { byId } from '../../../../src/logic/records';

/** Rule 273, for ticked operations. */
export const orderOutsideWork = async (input: Ticked, ctx: ActionContext<'erp_work_order_operation', unknown>) => {
  const ticked = tickedOf(input, ctx);
  mayPressOn(ctx, ticked, 'erp_keep_purchase_orders');
  return ctx.api.transaction(async () => {
    const seen = await byId(ctx, 'erp_work_order_operation', ticked, ['work_order']);
    const works = new Map<string, Awaited<ReturnType<typeof takeWorkOrder>>>();
    for (const id of [...new Set([...seen.values()].map(({ work_order }) => work_order))].sort()) works.set(id, await takeWorkOrder(ctx, id));
    const lines = await ctx.api.object('erp_purchase_order_line').find({ where: { work_order_operation: { $in: ticked } }, limit: 5000 });
    const orders = await byId(ctx, 'erp_purchase_order', lines.map(({ purchase_order }) => purchase_order));
    const wanted = new Map<string, Row[]>();
    for (const id of ticked) {
      const { order, operations } = works.get(seen.get(id)!.work_order)!;
      const operation = operations.find((step) => step.id === id)!;
      const drafted = lines.filter((line) => line.work_order_operation === id && !line.confirmed && orders.get(line.purchase_order)!.status === 'draft').reduce((sum, { quantity }) => sum + whole(quantity), 0);
      const left = whole(operation.left_to_do_quantity) - whole(operation.on_order_quantity || 0) - drafted;
      if (left > 0) wanted.set(operation.supplier, [...(wanted.get(operation.supplier) || []), {
        work_order_operation: id, item: operation.service, unit: order.base_unit, base_unit: order.base_unit, quantity: fromWhole(left), warehouse: order.product_warehouse, price: 6,
      } as unknown as Row]);
    }
    if (!wanted.size) throw { code: 'NO_OUTSIDE_WORK_TO_ORDER', reason: 'nothing_left', params: { operations: '-' } };
    for (const supplier of [...wanted.keys()].sort()) {
      const { id: purchase_order } = await ctx.api.object('erp_purchase_order').insert({ supplier, currency: 'USD', last_line_number: wanted.get(supplier)!.length });
      await ctx.api.object('erp_purchase_order_line').insert(wanted.get(supplier)!.map((line, i) => ({ ...line, purchase_order, line_number: i + 1 })) as never);
    }
    return { drafts: wanted.size };
  }, { require: true });
};
