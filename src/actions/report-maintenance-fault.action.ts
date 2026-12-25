import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { reportFault } from '../logic/maintenance/report-fault.js';
import { JOB_BUTTON_REFUSALS, STANDSTILL_REFUSALS } from '../maintenance/refusals.js';
import { refusals } from '../posting/refusals.js';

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
  handler: reportFault,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
