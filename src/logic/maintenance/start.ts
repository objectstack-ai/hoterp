import type { ActionContext } from '@objectstack/spec/ui';
import { pressedBy } from '../pressed.js';
import { refuseClosed, standsStillFrom, takeOwn } from './job-buttons.js';

type Input = { stands_still?: boolean | null };
/** Rule 163. */
export const start = async (input: Input, ctx: ActionContext<'erp_maintenance_job', Input>) => {
  pressedBy(ctx, 'erp_work_on_maintenance');
  await ctx.api.transaction(async () => {
    const { machine, job } = await takeOwn(ctx);
    refuseClosed(job);
    if (job.status !== 'open') throw { code: 'JOB_ALREADY_STARTED', params: { job: job.job_number } };
    const now = new Date().toISOString();
    const standstill = input.stands_still ? await standsStillFrom(ctx, machine, { since: now, cause: 'maintenance' }) : null;
    await ctx.api.object('erp_maintenance_job').update({ id: job.id, status: 'in_progress', started_at: now, assigned_to: job.assigned_to || ctx.user.id });
    if (standstill) await standstill.ofJob(job.id);
  }, { require: true });
};
