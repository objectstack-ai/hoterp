/**
 * What the hook of a production report does besides rule 8. It goes behind `draftOnly(PRODUCTION_REPORT)` (src/posting/drafts.ts). **Card 7 writes it**: rule 114 as
 * far as it is checked when a draft is saved. ⛔ Never copy it by hand.
 *
 * What a list shows of the order is stored with the report, and so is who entered it.
 */
export const reportAsSaved = `
      if (ctx.event !== 'beforeDelete') {
        const report = { ...before, ...ctx.input };
        const order = report.work_order && (await ctx.api.object('erp_work_order').findOne({ where: { id: report.work_order } }));
        if (order) Object.assign(ctx.input, { product: order.product, base_unit: order.base_unit });
        if (!id && ctx.user) ctx.input.person ??= ctx.user.id;
      }
`;
