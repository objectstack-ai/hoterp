import { outsideOnReport } from '../outside/receiving.js';
import { QUANTITIES } from '../posting/quantities.js';

/**
 * The pieces of a report (rule 114): none below zero, and no more decimals than the product has. The source text goes behind `QUANTITIES`, in the hook and in
 * front of whatever posts a report. ⛔ Never copy it by hand.
 */
export const MADE_PIECES = `
const checkPieces = (product, ...quantities) => {
  const decimals = Number(product.decimals);
  for (const quantity of quantities) {
    const refuse = (reason) => {
      throw { code: 'MADE_QUANTITY_NOT_POSSIBLE', reason, params: { item: product.code, quantity: String(quantity), decimals: String(decimals) } };
    };
    if (!(quantity >= 0)) refuse('negative');
    if (fromWhole(whole(quantity)) !== quantity || whole(quantity) % 10 ** (5 - decimals) !== 0) refuse(decimals === 0 ? 'whole' : 'decimals');
  }
};
`;

/**
 * What the hook of a production report does besides rule 8. It goes behind `draftOnly(PRODUCTION_REPORT)` (src/posting/drafts.ts). ⛔ Never copy it by hand.
 *
 * What a list shows of the order is stored with the report, and so is who entered it. A draft may lack a reason, or have more pieces than there are: posting
 * checks that. It is refused for an order that nothing can be posted for yet, or ever again (rule 110), so that an order that can be deleted never has reports,
 * and for an operation of another order. It is also refused for an operation that is not reported (rule 114): Release looks for drafts whose operation is no
 * longer reported, so none may begin as one. What an action writes it has checked by itself.
 */
export const reportAsSaved = `${QUANTITIES}${MADE_PIECES}
      if (ctx.event === 'beforeDelete') return;
      const report = { ...before, ...ctx.input };
      const order = report.work_order && (await ctx.api.object('erp_work_order').findOne({ where: { id: report.work_order } }));
      if (order) Object.assign(ctx.input, { product: order.product, base_unit: order.base_unit });
      if (!id && ctx.user) ctx.input.person ??= ctx.user.id;
      // Somebody at work is known by the operation, which may be corrected (rule 119).
      if (report.status === 'draft' && report.started_at && report.person) ctx.input.started_key = report.operation + '|' + report.person;
      if (!ctx.user || ctx.session?.isSystem || !order || !report.operation) return; // the platform refuses a report without an order or an operation

      if (order.status === 'cancelled' || (order.status === 'draft' && !order.first_released_at))
        throw { code: 'WORK_ORDER_NOT_RELEASED', reason: order.status === 'draft' ? 'never' : 'cancelled', params: { order: order.order_number } };
      const operation = await ctx.api.object('erp_work_order_operation').findOne({ where: { id: report.operation } });
      if (operation && (operation.work_order !== order.id || !operation.reported)) {
        const params = { operation: operation.operation_number + ' ' + operation.name, order: order.order_number };
        throw { code: 'OPERATION_NOT_REPORTED', ...(operation.work_order === order.id ? {} : { reason: 'other_order' }), params };
      }
${outsideOnReport}
      const product = await ctx.api.object('erp_item').findOne({ where: { id: order.product } });
      checkPieces(product, Number(report.good_quantity || 0), Number(report.scrapped_quantity || 0));
`;
