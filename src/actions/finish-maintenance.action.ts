import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { COUNTS_ON, ENDS_STANDSTILL, JOB_BUTTON_REFUSALS, jobButtonBody, REFUSE_CLOSED, STANDSTILL_REFUSALS, TEXTS_BEFORE } from '../maintenance/job-buttons.js';
import { READING_REFUSALS } from '../maintenance/meters.js';
import { NOTICES } from '../maintenance/notices.js';
import { runsAgain } from '../maintenance/runs-again.js';
import { STEPS_OF_JOB } from '../maintenance/steps.js';
import { DAYS } from '../posting/days.js';
import { refusals } from '../posting/refusals.js';

/**
 * Everything that is missing is named at once. A field that the dialog leaves out stays as it is on the job.
 *
 * The day of a report is told by the time zone in Company Settings, and `today` by the platform's (src/posting/days.ts). So today is never too early for a report.
 */
const FINISH = `
pressedBy('erp_work_on_maintenance');
const title = await ctx.text('title', holes('job', 'machine'));
const message = await ctx.text('message', holes('subject', 'work_done'));
return ctx.api.transaction(async () => {
  const { machine, job, plan, today } = await takeOwn();
  refuseClosed(job);
  const { job_number } = job;

  const done_on = input.done_on ? dayText(input.done_on) : today;
  if (done_on > today) throw { code: 'DATE_IN_FUTURE', params: { date: done_on, today } };
  const [last] = plan
    ? await Jobs.find({ where: { plan: plan.id, plan_job_number: { $lt: job.plan_job_number } }, orderBy: [{ field: 'plan_job_number', order: 'desc' }], limit: 1 })
    : [];
  const other_date = last && dayText(last.done_on || last.cancelled_on);
  if (last && done_on < other_date)
    throw { code: 'DONE_TOO_EARLY', ...(last.done_on ? {} : { reason: 'cancelled' }), params: { job: job_number, date: done_on, other: last.job_number, other_date } };
  // A repair that another job found was not reported by anybody (rule 165).
  const reportedOn = job.reported_at && !job.found_by && done_on < today ? (await dayWhereTheCompanyIs())(job.reported_at) : done_on;
  if (done_on < reportedOn) throw { code: 'DONE_TOO_EARLY', reason: 'reported', params: { job: job_number, date: done_on, other_date: reportedOn } };

  const steps = await stepsOf(job.id);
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
  await planCountsOn(plan);
  await endsWith(machine, done_on, today);
  const repair = await repairOf(job, machine, steps);
  await tell([job.reported_by], {
    about: 'done|' + job.id + '|' + Date.now(), maintenance_job: job.id,
    title: filled(title, { job: job_number, machine: machine.name }),
    message: isEmpty(work_done) ? job.subject : filled(message, { subject: job.subject, work_done }),
  });
  return repair ? { outcome: 'repair', repair: repair.job_number, repair_id: repair.id } : {};
}, { require: true });
`;

/** Rules 164 and 165, and 170 for the machine. ⛔ The body does not name the cost: whoever may not see it would get 404. */
export const FinishMaintenance = defineAction({
  name: 'erp_finish_maintenance',
  label: 'Finish',
  objectName: 'erp_maintenance_job',
  icon: 'check',
  type: 'script',
  variant: 'primary',
  order: 2,
  locations: ['record'],
  requiredPermissions: ['erp_work_on_maintenance'],
  visible: P`record.status in ['open', 'in_progress']`,
  description: 'Every step needs a result first.',
  submitText: 'Finish',
  params: [
    { name: 'done_on', label: 'Done On', type: 'date', helpText: 'Leave empty for today.' },
    { field: 'work_done', defaultFromRow: true, helpText: 'A repair needs it.' },
    { field: 'hours_worked', defaultFromRow: true },
    { name: 'reading', label: 'Meter Shows', type: 'number', helpText: 'Only for a machine with a meter. A plan that goes by the meter needs it.' },
    ...runsAgain,
  ],
  successMessage: '{{ record.job_number }} is done.',
  outcomeMessages: { repair: '{{ record.job_number }} is done. {{ result.repair }} is a new repair for the steps that are not OK.' },
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Finishes a maintenance job. Every step of the job needs a result first, and a note where it was put right or is not OK. A repair needs the work done. The job of a plan that goes by the meter needs what the meter shows. Steps that are not OK make a new repair, which the answer names.',
  },
  refusals: refusals(
    ...JOB_BUTTON_REFUSALS, 'JOB_ALREADY_DONE', 'JOB_IS_CANCELLED', 'DATE_IN_FUTURE', 'DONE_TOO_EARLY', 'JOB_INCOMPLETE', 'TIME_WITHOUT_ANSWER', 'RUNS_SINCE_MISSING',
    ...STANDSTILL_REFUSALS, ...READING_REFUSALS,
  ),
  // What whoever reported the fault is told (rule 174).
  texts: {
    title: { message: '{{machine}}: {{job}} is done', params: ['machine', 'job'] },
    message: { message: '{{subject}}. What was done: {{work_done}}', params: ['subject', 'work_done'] },
  },
  body: jobButtonBody(FINISH, DAYS, REFUSE_CLOSED, COUNTS_ON, ENDS_STANDSTILL, NOTICES, TEXTS_BEFORE, STEPS_OF_JOB),
});
