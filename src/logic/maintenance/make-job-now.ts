import type { ActionContext } from '@objectstack/spec/ui';
import { pressedBy } from '../pressed.js';

/**
 * Rule 159. It only inserts the job: the hooks of a new job do the rest (`jobMade` and `jobGetsLines` in plans.ts).
 * All of it is one transaction that ends with the button: when the platform stops the button because it took too long, no job is left behind the error.
 */
export const makeJobNow = async (_input: unknown, ctx: ActionContext<'erp_maintenance_plan'>) => {
  pressedBy(ctx, 'erp_work_on_maintenance');
  const { id: plan, equipment, name: subject } = ctx.record;
  return ctx.api.transaction(async () => {
    const { id, job_number } = await ctx.api.object('erp_maintenance_job').insert({ plan, equipment, subject });
    return { id, job_number };
  }, { require: true });
};
