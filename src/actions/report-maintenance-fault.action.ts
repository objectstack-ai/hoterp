import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { BEGINS_STANDSTILL, JOB_BUTTON_REFUSALS, jobButtonBody, STANDSTILL_REFUSALS } from '../maintenance/job-buttons.js';
import { refusals } from '../posting/refusals.js';

/**
 * A body is not checked for the files that its parameters name, so it looks the picture up: it has to be one that the caller uploaded. Whoever reported something is known
 * from here on, and the answer says who the repair went to, because no notice rings that person's phone.
 */
const REPORT = `
pressedBy();
if (input.picture) {
  const file = await ctx.api.object('sys_file').findOne({ where: { id: input.picture }, fields: ['id', 'owner_id'] });
  if (!file || file.owner_id !== ctx.user.id) throw { code: 'PICTURE_NOT_FOUND' };
}
return ctx.api.transaction(async () => {
  const machine = await takeMachine(ctx.recordId);
  if (!machine) throw { code: 'DOCUMENT_NOT_FOUND' };
  if (!machine.active) throw { code: 'MACHINE_INACTIVE', reason: 'report', params: { machine: machineOf(machine) } };
  if (input.since && !input.stands_still) throw { code: 'TIME_WITHOUT_ANSWER', params: { machine: machineOf(machine) } };
  const now = new Date().toISOString();
  const standstill = input.stands_still ? await standsStillFrom(machine, { since: input.since, cause: 'breakdown' }) : null;
  const others = await Jobs.find({
    where: { equipment: machine.id, kind: 'repair', status: { $in: ['open', 'in_progress'] } }, orderBy: [{ field: 'job_number', order: 'asc' }], fields: ['job_number'], limit: 1000,
  });
  const job = await Jobs.insert({
    kind: 'repair', equipment: machine.id, subject: input.what, picture: input.picture || null, reported_by: ctx.user.id, reported_at: now, assigned_to: machine.responsible,
  });
  if (standstill) await standstill.ofJob(job.id);
  const { name: responsible } = await ctx.api.object('sys_user').findOne({ where: { id: machine.responsible }, fields: ['id', 'name'] });
  return {
    id: job.id, job_number: job.job_number, responsible,
    ...(others.length ? { outcome: 'others', others: others.map(({ job_number }) => job_number).join(', ') } : {}),
  };
}, { require: true });
`;

/** Rule 162. For everybody who sees the machine: it asks for no capability. It also asks whether the machine stands still when it does already: src/maintenance/runs-again.ts says why. */
export const ReportMaintenanceFault = defineAction({
  name: 'erp_report_maintenance_fault',
  label: 'Report a Fault',
  objectName: 'erp_equipment',
  icon: 'triangle-alert',
  type: 'script',
  variant: 'primary',
  order: 1, // the first button on a phone
  locations: ['record'],
  visible: P`record.active == true`,
  description: 'It goes to the person who maintains {{ record.name }}, and you are told when it is repaired.',
  submitText: 'Report',
  params: [
    { name: 'what', label: 'What Is Wrong', type: 'textarea', required: true },
    { name: 'picture', label: 'Picture', type: 'image', helpText: 'Take one or choose one, if it helps.' },
    { name: 'stands_still', label: 'The Machine Stands Still', type: 'boolean', defaultValue: false, helpText: 'So that it cannot be used.' },
    { name: 'since', label: 'Standing Still Since', type: 'datetime', helpText: 'Only when it stands still. Leave empty for now.' },
  ],
  successMessage: '{{ result.job_number }} is reported to {{ result.responsible }}.',
  outcomeMessages: { others: '{{ result.job_number }} is reported to {{ result.responsible }}. These repairs of the machine are not finished yet: {{ result.others }}.' },
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Reports a fault on a machine: makes a repair job for the person who maintains it. Say what is wrong, and whether the machine stands still and since when. Another report of the same fault makes another job, so look for an unfinished repair of the machine first.',
  },
  refusals: refusals(...JOB_BUTTON_REFUSALS, 'PICTURE_NOT_FOUND', 'MACHINE_INACTIVE', 'TIME_WITHOUT_ANSWER', ...STANDSTILL_REFUSALS),
  body: jobButtonBody(REPORT, BEGINS_STANDSTILL),
});
