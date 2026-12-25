import type { ActionContext } from '@objectstack/spec/ui';
import { dayText } from '../days.js';
import { pressedBy } from '../pressed.js';
import { planCountsOn, takeOwn } from './job-buttons.js';
import { isClosed, machineOf } from './machines.js';

/** Rule 167. The reading that Finish wrote is deleted. The repair that Finish made of a step, and the standstill that it ended, stay as they are. */
export const reopen = async (_input: unknown, ctx: ActionContext<'erp_maintenance_job'>) => {
  pressedBy(ctx, 'erp_manage_maintenance');
  await ctx.api.transaction(async () => {
    const Jobs = ctx.api.object('erp_maintenance_job');
    const { machine, job, plan } = await takeOwn(ctx);
    const { job_number } = job;
    if (!isClosed(job)) throw { code: 'JOB_NOT_CLOSED', params: { job: job_number } };
    const [later] = plan
      ? await Jobs.find({ where: { plan: plan.id, plan_job_number: { $gt: job.plan_job_number! } }, orderBy: [{ field: 'plan_job_number', order: 'asc' }], limit: 1 })
      : [];
    if (later)
      throw {
        code: 'PLAN_HAS_LATER_JOB', ...(later.due_on ? {} : { reason: 'run' }),
        params: { job: job_number, later: later.job_number, due_on: dayText(later.due_on), due_run: String(later.due_run) },
      };
    if (!machine.active) throw { code: 'MACHINE_INACTIVE', reason: 'reopen', params: { job: job_number, machine: machineOf(machine) } };

    const Readings = ctx.api.object('erp_meter_reading');
    const reading = await Readings.findOne({ where: { maintenance_job: job.id }, fields: ['id'] });
    if (reading) await Readings.delete({ where: { id: reading.id } });
    await Jobs.update({
      id: job.id, status: job.started_at ? 'in_progress' : 'open', done_on: null, cancelled_on: null, cancelled_when_due: false, skipped_on: null, skipped_at: null, cancellation_reason: null,
      end_reading: null, end_run: null, machine_stands_still: Boolean(machine.standing_still_since),
    });
    await planCountsOn(ctx, plan);
  }, { require: true });
};
