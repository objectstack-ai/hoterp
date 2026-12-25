import type { Operation } from '../../production/work-orders.js';
import { QUALITY_LOCKS } from '../locks.js';

/**
 * The inspection plan of an operation, on a bill of materials and on a work order: rule 201 of docs/stages/06-quality/design.md. Source texts. ⛔ Never copy them by hand.
 * That a plan stays active while an operation names it is in src/logic/quality/plans-of-operations.ts.
 */

/**
 * For the hooks of both kinds of operations, behind `lineOfDraft`, which holds the bill or the order: only an active plan is set by a person (INSPECTION_PLAN_INACTIVE). The plan is
 * taken, so that nobody makes it inactive before the operation is saved. One that is not there the platform refuses. Leaves `getsPlan`: a person sets a plan that it did not have.
 *
 * New Version, Load Bill, Copy and the first save copy the plan as it is. Activate and Release look at it again.
 */
export const OPERATION_PLAN = `${QUALITY_LOCKS}
      const getsPlan = Boolean(byPerson && ctx.event !== 'beforeDelete' && line.plan && line.plan !== before?.plan);
      if (getsPlan) {
        const chosen = await takeInspectionPlan(line.plan);
        if (chosen && !chosen.active) throw { code: 'INSPECTION_PLAN_INACTIVE', params: { plan: chosen.name } };
      }
`;

export interface InactivePlans {
  /**
   * The operations whose plan is not active any more, each with the name of that plan. For Activate and Release, which hold the bill or the order. `planBy` answers a plan by its id:
   * inside the transaction `takeInspectionPlan`, so that none is made inactive before it ends.
   */
  inactivePlansOf(operations: Operation[], planBy: (id: string) => Promise<Record<string, unknown> | null>): Promise<{ operation: Operation; plan: string }[]>;
}

export const INACTIVE_PLANS = `
const inactivePlansOf = async (operations, planBy) => {
  const inactive = new Map();
  // Sorted, because two orders may name the same two plans the other way round.
  for (const id of [...new Set(operations.map(({ plan }) => plan).filter(Boolean))].sort((a, b) => (a < b ? -1 : 1))) {
    const plan = await planBy(id);
    if (!plan.active) inactive.set(id, plan.name);
  }
  return operations.filter(({ plan }) => inactive.has(plan)).map((operation) => ({ operation, plan: inactive.get(operation.plan) }));
};
`;
