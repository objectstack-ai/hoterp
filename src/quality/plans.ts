/**
 * What rule 201 of docs/stages/06-quality/design.md asks of a plan and of all its checks together. Source texts for the hooks in
 * src/hooks/inspection-plan.hook.ts and src/hooks/item-plans.hook.ts. ⛔ Never copy them by hand.
 */

/** The plans of an item. Part 6Q-2 adds the one for what is made. */
const PLANS_OF_ITEM = ['inspect_when_received', 'inspect_when_returned'];

/**
 * For the hook of a plan, after `QUALITY_LOCKS`, before update and delete: a plan that an item names stays active and is not deleted (INSPECTION_PLAN_IN_USE), and neither
 * is one that has inspections (INSPECTION_PLAN_KEPT). An item takes its plan by the same lock (src/hooks/item-plans.hook.ts), and so does whoever chooses one for an
 * inspection, so nobody sets one that is being made inactive. ⛔ What takes a plan writes it too, so this looks only at one that stops being active.
 */
export const planSaved = `
      const deleted = ctx.event === 'beforeDelete';
      if (deleted || (ctx.previous.active && ctx.input.active === false)) {
        const plan = await takeInspectionPlan(ctx.previous.id);
        const { id, name } = plan || ctx.previous;
        const items = await ctx.api.object('erp_item').find({
          where: { $or: ${JSON.stringify(PLANS_OF_ITEM)}.map((field) => ({ [field]: id })) }, orderBy: [{ field: 'code', order: 'asc' }], fields: ['id', 'code'], limit: 11,
        });
        if (items.length) {
          const named = [...items.slice(0, 10).map(({ code }) => code), ...(items.length > 10 ? ['…'] : [])].join(', ');
          throw { code: 'INSPECTION_PLAN_IN_USE', ...(deleted ? { reason: 'delete' } : {}), params: { plan: name, items: named } };
        }
        if (deleted && (await ctx.api.object('erp_inspection').findOne({ where: { plan: id }, fields: ['id'] }))) throw { code: 'INSPECTION_PLAN_KEPT', params: { plan: name } };
      }
`;

/**
 * For the hook of a check, after insert and update: at most 50 checks, and 200 rows to fill in (INSPECTION_PLAN_FULL). `ctx.result` is the check. Before the insert the
 * checks of one import do not see each other, afterwards they do. The hook before it has taken the plan. What is thrown here takes the check back.
 */
export const roomForChecks = `
      const { inspection_plan, what } = { ...ctx.previous, ...ctx.result };
      const checks = await ctx.api.object('erp_inspection_plan_check').find({ where: { inspection_plan }, fields: ['id', 'kind', 'pieces'], limit: 51 });
      const rows = checks.reduce((sum, { kind, pieces }) => sum + (kind === 'measured' ? Number(pieces) || 1 : 1), 0);
      if (checks.length > 50 || rows > 200) {
        const plan = (await ctx.api.object('erp_inspection_plan').findOne({ where: { id: inspection_plan }, fields: ['id', 'name'] })).name;
        throw { code: 'INSPECTION_PLAN_FULL', ...(checks.length > 50 ? { params: { plan } } : { reason: 'rows', params: { plan, what, rows: String(rows) } }) };
      }
`;

/** For the hook of an item, after `QUALITY_LOCKS`, before insert and update: only an active plan is set on it (INSPECTION_PLAN_INACTIVE). A plan that is not there the platform refuses. */
export const plansOfItem = `
      const chosen = ${JSON.stringify(PLANS_OF_ITEM)}.map((field) => (ctx.input[field] !== ctx.previous?.[field] ? ctx.input[field] : null));
      // Sorted, because two items may name the same two plans the other way round.
      for (const id of [...new Set(chosen.filter(Boolean))].sort((a, b) => (a < b ? -1 : 1))) {
        const plan = await takeInspectionPlan(id);
        if (plan && !plan.active) throw { code: 'INSPECTION_PLAN_INACTIVE', params: { plan: plan.name } };
      }
`;
