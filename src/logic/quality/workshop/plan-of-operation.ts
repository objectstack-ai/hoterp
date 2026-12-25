import type { AppRecord } from '@objectstack/spec/data';
import type { LineHook } from '../../context.js';
import { takeInspectionPlan } from '../../locks.js';
import { compare } from '../../records.js';

/**
 * The inspection plan of an operation, on a bill of materials and on a work order: rule 201 of docs/stages/06-quality/design.md. That a plan stays active while an operation
 * names it is in ../plans-of-operations.ts.
 */

/**
 * For the hooks of both kinds of operations, once `operationOfDraft` holds the bill or the order: only an active plan is set by a person (INSPECTION_PLAN_INACTIVE). The plan is
 * taken, so that nobody makes it inactive before the operation is saved. One that is not there the platform refuses. Answers whether a person sets a plan that it did not have.
 *
 * New Version, Load Bill, Copy and the first save copy the plan as it is. Activate and Release look at it again.
 */
export const getsPlan = async (ctx: LineHook, { line, before, byPerson }: { line: { plan?: string | null }; before?: { plan?: string | null } | null; byPerson: unknown }): Promise<boolean> => {
  if (!byPerson || ctx.event === 'beforeDelete' || !line.plan || line.plan === before?.plan) return false;
  const chosen = await takeInspectionPlan(ctx, line.plan);
  if (chosen && !chosen.active) throw { code: 'INSPECTION_PLAN_INACTIVE', params: { plan: chosen.name } };
  return true;
};

/**
 * The operations whose plan is not active any more, each with the name of that plan. For Activate and Release, which hold the bill or the order. `planBy` answers a plan by its id:
 * inside the transaction `takeInspectionPlan`, so that none is made inactive before it ends.
 */
export const inactivePlansOf = async <Of extends { plan?: string | null }>(
  operations: Of[], planBy: (id: string) => Promise<AppRecord<'erp_inspection_plan'> | null>,
): Promise<{ operation: Of; plan: string }[]> => {
  const inactive = new Map<string, string>();
  // Sorted, because two orders may name the same two plans the other way round.
  for (const id of [...new Set(operations.flatMap(({ plan }) => plan || []))].sort(compare)) {
    const plan = (await planBy(id))!;
    if (!plan.active) inactive.set(id, plan.name);
  }
  return operations.flatMap((operation) => (operation.plan && inactive.has(operation.plan) ? [{ operation, plan: inactive.get(operation.plan)! }] : []));
};
