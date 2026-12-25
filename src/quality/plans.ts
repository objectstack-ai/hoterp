import { PLANS_OF_ITEM } from '../logic/quality/plans.js';

/** What rule 201 of docs/stages/06-quality/design.md asks of an item. Source text for the hook in src/hooks/item-plans.hook.ts. ⛔ Never copy it by hand. The rest of the rule: src/logic/quality/plans.ts. */

/** For the hook of an item, after `QUALITY_LOCKS`, before insert and update: only an active plan is set on it (INSPECTION_PLAN_INACTIVE). A plan that is not there the platform refuses. */
export const plansOfItem = `
      const chosen = ${JSON.stringify(PLANS_OF_ITEM)}.map((field) => (ctx.input[field] !== ctx.previous?.[field] ? ctx.input[field] : null));
      // Sorted, because two items may name the same two plans the other way round.
      for (const id of [...new Set(chosen.filter(Boolean))].sort((a, b) => (a < b ? -1 : 1))) {
        const plan = await takeInspectionPlan(id);
        if (plan && !plan.active) throw { code: 'INSPECTION_PLAN_INACTIVE', params: { plan: plan.name } };
      }
`;
