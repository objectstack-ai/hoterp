import type { ActionContext } from '@objectstack/spec/ui';
import { pressedBy } from './job-buttons.js';

/**
 * Rule 159. It only inserts the job: the hooks of a new job do the rest (`jobMade` and `jobGetsLines` in plans.ts), and all of them run in the transaction of that insert.
 */
export const makeJobNow = async (_input: unknown, ctx: ActionContext<'erp_maintenance_plan'>) => {
  pressedBy(ctx, 'erp_work_on_maintenance');
  const { id: plan, equipment, name: subject } = ctx.record;
  const { id, job_number } = await ctx.api.object('erp_maintenance_job').insert({ plan, equipment, subject });
  return { id, job_number };
};
