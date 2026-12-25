import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { COUNTS_ON, JOB_BUTTON_REFUSALS, jobButtonBody } from '../maintenance/job-buttons.js';
import { READING_REFUSALS } from '../maintenance/meters.js';
import { refusals } from '../posting/refusals.js';

/**
 * The buttons about the meter of a machine: rules 152 to 154. They only write the reading. What it may be, its run and what the machine then shows is for the hooks of
 * the reading (src/maintenance/meters.ts), and what these refuse comes out of the button.
 */
const Readings = "ctx.api.object('erp_meter_reading')";

/** For everybody who sees the machine: the driver sees the kilometres. */
export const EnterMaintenanceReading = defineAction({
  name: 'erp_enter_maintenance_reading',
  label: 'Enter Reading',
  objectName: 'erp_equipment',
  icon: 'gauge',
  type: 'script',
  order: 2, // the second button on a phone
  locations: ['record'],
  visible: P`record.active == true && has(record.meter_unit) && record.meter_unit != null`,
  description: 'What the meter of {{ record.name }} shows.',
  submitText: 'Save',
  params: [
    { name: 'value', label: 'Meter Shows', type: 'number', required: true },
    { name: 'read_on', label: 'Read On', type: 'date', helpText: 'Leave empty for today.' },
  ],
  successMessage: '{{ record.name }}: {{ result.value }} is saved.',
  refreshAfter: true,
  refusals: refusals(...JOB_BUTTON_REFUSALS, ...READING_REFUSALS),
  body: jobButtonBody(`
pressedBy();
const { value } = await ${Readings}.insert({ equipment: ctx.recordId, value: Number(input.value), read_on: input.read_on ? dayText(input.read_on) : null });
return { value };
`),
});

/** Rule 153. The two readings are written one after the other while this holds the machine, so nobody's reading comes between them. */
export const ReplaceMaintenanceMeter = defineAction({
  name: 'erp_replace_maintenance_meter',
  label: 'Replace Meter',
  objectName: 'erp_equipment',
  icon: 'refresh-cw',
  type: 'script',
  order: 9,
  locations: ['record'],
  requiredPermissions: ['erp_manage_maintenance'],
  visible: P`record.active == true && has(record.meter_unit) && record.meter_unit != null`,
  description: 'For a new meter on {{ record.name }}, today. How much it has run in all goes on, so its plans stay right.',
  submitText: 'Replace Meter',
  params: [
    { name: 'last_value', label: 'The Old Meter Shows', type: 'number', required: true },
    { name: 'first_value', label: 'The New Meter Shows', type: 'number', required: true, defaultValue: 0 },
  ],
  successMessage: 'The meter of {{ record.name }} is replaced.',
  refreshAfter: true,
  refusals: refusals(...JOB_BUTTON_REFUSALS, ...READING_REFUSALS),
  body: jobButtonBody(`
pressedBy('erp_manage_maintenance');
return ctx.api.transaction(async () => {
  const machine = await takeMachine(ctx.recordId);
  if (!machine) throw { code: 'DOCUMENT_NOT_FOUND' };
  await ${Readings}.insert({ equipment: machine.id, value: Number(input.last_value) });
  await ${Readings}.insert({ equipment: machine.id, value: Number(input.first_value), new_meter: true });
}, { require: true });
`),
});

/**
 * Rule 154, for the reading that Finish wrote. In the order of `src/maintenance/locks.ts`: the machine, this job, the unfinished job of its plan, and only then the plan.
 * The plan may have another unfinished job by the time it is taken; then nothing is changed.
 *
 * When this job is the one from which the plan counts, *next due at* follows, and what the unfinished job is due at moves by as much as the run of the reading has
 * changed. Whether that job is overdue is written by the next maintenance check.
 */
export const CorrectMaintenanceReading = defineAction({
  name: 'erp_correct_maintenance_reading',
  label: 'Correct Reading',
  objectName: 'erp_maintenance_job',
  icon: 'gauge',
  type: 'script',
  order: 10,
  locations: ['record'],
  requiredPermissions: ['erp_manage_maintenance'],
  visible: P`record.status == 'done' && has(record.end_reading) && record.end_reading != null`,
  description: 'For a reading that was typed wrong when the job was finished. When its plan is next due is worked out again.',
  submitText: 'Save',
  params: [{ name: 'value', label: 'The Meter Showed', type: 'number', required: true }],
  successMessage: 'The reading of {{ record.job_number }} is corrected.',
  refreshAfter: true,
  refusals: refusals(...JOB_BUTTON_REFUSALS, 'JOB_HAS_NO_READING', ...READING_REFUSALS),
  body: jobButtonBody(`
pressedBy('erp_manage_maintenance');
return ctx.api.transaction(async () => {
  const machine = await takeMachine(ctx.record.equipment);
  const job = await takeJob(ctx.recordId);
  if (!machine || !job) throw { code: 'DOCUMENT_NOT_FOUND' };
  const before = job.status === 'done' ? await ${Readings}.findOne({ where: { maintenance_job: job.id } }) : null;
  if (!before) throw { code: 'JOB_HAS_NO_READING', params: { job: job.job_number } };
  const unfinishedOfPlan = async () => (job.plan ? await Jobs.findOne({ where: { plan: job.plan, status: { $in: ['open', 'in_progress'] } }, fields: ['id'] }) : null);
  const found = await unfinishedOfPlan();
  const unfinished = found ? await takeJob(found.id) : null;
  const plan = job.plan ? await takePlan(job.plan) : null;
  if ((await unfinishedOfPlan())?.id !== found?.id) throw { code: 'DOCUMENT_BUSY', params: { document: plan.name } };

  await ${Readings}.update({ id: before.id, value: Number(input.value) });
  const after = await ${Readings}.findOne({ where: { id: before.id } });
  await Jobs.update({ id: job.id, end_reading: after.value, end_run: after.run });
  if (!plan || (await countedFrom(plan))?.id !== job.id) return;
  await planCountsOn(plan);
  if (unfinished && unfinished.due_run != null) await Jobs.update({ id: unfinished.id, due_run: plus(unfinished.due_run, minus(after.run, before.run)) });
}, { require: true });
`, COUNTS_ON),
});
