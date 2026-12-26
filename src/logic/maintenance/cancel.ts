import type { ActionContext } from '@objectstack/spec/ui';
import { callerMay } from '../context.js';
import { isEmpty, pressedBy } from '../pressed.js';
import { filled, holes } from '../texts.js';
import { skips } from './due.js';
import { endsWith, planCountsOn, refuseClosed, takeOwn, type RunsAgain } from './job-buttons.js';
import { tell } from './notices.js';

type Input = RunsAgain & { reason: string };
/**
 * Rules 157 and 166, and 170 for the machine. Whether the job was due is asked while it is still unfinished: *next due* is then that of the jobs before it. What it
 * skipped is kept on the job, because the plan counts on from it (rule 157).
 */
export const cancel = async (input: Input, ctx: ActionContext<'erp_maintenance_job', Input>) => {
  pressedBy(ctx, 'erp_work_on_maintenance');
  const title = await ctx.text('title', holes('job', 'machine'));
  const message = await ctx.text('message', holes('subject', 'reason'));
  return ctx.api.transaction(async () => {
    const { machine, job, plan, today } = await takeOwn(ctx);
    const { job_number } = job;
    if (plan && !callerMay(ctx, 'erp_manage_maintenance')) throw { code: 'CANCEL_NOT_ALLOWED', params: { job: job_number, plan: plan.name } };
    refuseClosed(job);
    if (isEmpty(input.reason)) throw { code: 'CANCEL_REASON_MISSING', params: { job: job_number } };

    const skipped = plan ? skips(plan, job, today, machine.meter_run) : { cancelled_when_due: false };
    await ctx.api.object('erp_maintenance_job').update({
      id: job.id, status: 'cancelled', cancelled_on: today, ...skipped, cancellation_reason: input.reason, meter_unit: machine.meter_unit,
      overdue: false, overdue_since: null, machine_stands_still: false,
    });
    if (skipped.cancelled_when_due) await planCountsOn(ctx, plan); // otherwise nothing is skipped, and next due stays
    await endsWith(ctx, machine, today, today);
    const drafts = await ctx.api.object('erp_stock_movement').find({
      where: { maintenance_job: job.id, status: 'draft', movement_type: 'issue' }, orderBy: [{ field: 'movement_number', order: 'asc' }], fields: ['movement_number'], limit: 1000,
    });
    await tell(ctx, [job.reported_by], {
      about: 'cancelled|' + job.id + '|' + Date.now(), maintenance_job: job.id,
      title: filled(title, { job: job_number, machine: machine.name }),
      message: filled(message, { subject: job.subject, reason: input.reason }),
    });
    return drafts.length ? { outcome: 'drafts', drafts: drafts.map(({ movement_number }) => movement_number).join(', ') } : {};
  }, { require: true });
};
