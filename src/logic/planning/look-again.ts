import type { Plan, PlanInput } from '../../planning/calculate.js';
import type { Ctx } from '../context.js';
import { dayOf } from '../days.js';
import { plannedOf } from '../production/order-numbers.js';
import { askedQuantity, fromWhole, rounded, whole } from '../quantities.js';
import { calculation } from './calculation.js';
import { reading } from './reading.js';

const calculate = calculation({ whole, fromWhole, rounded, plannedOf });

/**
 * These items as they are now, at most 500, each planned alone with the calculation of the run: the open suggestions to make of other items need what they need, and nothing that is open for
 * these items themselves is counted as there. Undefined when nothing is planned, because Settings name no active main warehouse.
 */
export const lookAgain = async (ctx: Ctx, items: string[], today: string): Promise<{ input: PlanInput; plan: Plan } | undefined> => {
  const { input, refused } = await reading({ api: ctx.api, whole, askedQuantity, dayOf: (moment) => dayOf(ctx, moment) })(today, async () => undefined, items);
  if (!input) {
    if (refused[0] === 'no_main_warehouse' || refused[0] === 'main_warehouse_inactive') return undefined;
    throw new Error(`These items cannot be planned: ${refused[0]}`); // more needs and supplies than a run reads
  }
  const plan = await calculate(input);
  if ('refused' in plan) throw new Error(`These items cannot be planned: ${plan.refused[0]}`);
  return { input, plan };
};
