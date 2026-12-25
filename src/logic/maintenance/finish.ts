import type { ActionContext } from '@objectstack/spec/ui';
import { dayOf, dayText } from '../days.js';
import { isEmpty, pressedBy } from '../pressed.js';
import { filled, holes } from '../texts.js';
import { endsWith, planCountsOn, refuseClosed, takeOwn, type RunsAgain } from './job-buttons.js';
import { tell } from './notices.js';
import { missingOnSteps, repairOf, stepsOf } from './steps.js';

type Input = RunsAgain & { done_on?: string | null; work_done?: string | null; hours_worked?: number | null; reading?: number | string | null };
/** Rules 164 and 165, and 170 for the machine. Everything that is missing is named at once. A field that the dialog leaves out stays as it is on the job. */
export const finish = async (input: Input, ctx: ActionContext<'erp_maintenance_job', Input>) => {
  pressedBy(ctx, 'erp_work_on_maintenance');
  const title = await ctx.text('title', holes('job', 'machine'));
  const message = await ctx.text('message', holes('subject', 'work_done'));
  return ctx.api.transaction(async () => {
    const Jobs = ctx.api.object('erp_maintenance_job');
    const { machine, job, plan, today } = await takeOwn(ctx);
    refuseClosed(job);
    const { job_number } = job;

    const done_on = input.done_on ? dayText(input.done_on) : today;
    if (done_on > today) throw { code: 'DATE_IN_FUTURE', params: { date: done_on, today } };
    const [last] = plan
      ? await Jobs.find({ where: { plan: plan.id, plan_job_number: { $lt: job.plan_job_number! } }, orderBy: [{ field: 'plan_job_number', order: 'desc' }], limit: 1 })
      : [];
    const other_date = last && dayText(last.done_on || last.cancelled_on);
    if (last && done_on < other_date)
      throw { code: 'DONE_TOO_EARLY', ...(last.done_on ? {} : { reason: 'cancelled' }), params: { job: job_number, date: done_on, other: last.job_number, other_date } };
    // A repair that another job found was not reported by anybody (rule 165).
    const reportedOn = job.reported_at && !job.found_by ? dayOf(ctx, job.reported_at) : done_on;
    if (done_on < reportedOn) throw { code: 'DONE_TOO_EARLY', reason: 'reported', params: { job: job_number, date: done_on, other_date: reportedOn } };

    const steps = await stepsOf(ctx, job.id);
    const work_done = input.work_done === undefined ? job.work_done : input.work_done;
    const hours_worked = input.hours_worked === undefined ? job.hours_worked : input.hours_worked;
    const missing = missingOnSteps(steps);
    if (job.kind === 'repair' && isEmpty(work_done)) missing.push({ reason: 'work_done' });
    if (job.certificate_required && !job.certificate) missing.push({ reason: 'certificate' });
    const read = !isEmpty(input.reading); // the hook of the reading refuses one for a machine without a meter
    if (plan && plan.every_run != null && !read) missing.push({ reason: 'reading' });
    if (missing.length) throw { code: 'JOB_INCOMPLETE', reasons: missing, params: { job: job_number } };

    const reading = read
      ? await ctx.api.object('erp_meter_reading').insert({ equipment: machine.id, read_on: done_on, value: Number(input.reading), maintenance_job: job.id })
      : { value: null, run: null };
    await Jobs.update({
      id: job.id, status: 'done', done_on, work_done, hours_worked, end_reading: reading.value, end_run: reading.run, meter_unit: machine.meter_unit,
      overdue: false, overdue_since: null, machine_stands_still: false,
    });
    await planCountsOn(ctx, plan);
    await endsWith(ctx, machine, done_on, today);
    const repair = await repairOf(ctx, job, machine, steps);
    await tell(ctx, [job.reported_by], {
      about: 'done|' + job.id + '|' + Date.now(), maintenance_job: job.id,
      title: filled(title, { job: job_number, machine: machine.name }),
      message: isEmpty(work_done) ? job.subject : filled(message, { subject: job.subject, work_done }),
    });
    return repair ? { outcome: 'repair', repair: repair.job_number, repair_id: repair.id } : {};
  }, { require: true });
};
