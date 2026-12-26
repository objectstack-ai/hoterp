import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { correctReading, enterReading, replaceMeter } from '../logic/maintenance/meter-buttons.js';
import { JOB_BUTTON_REFUSALS, READING_REFUSALS } from '../maintenance/refusals.js';
import { refusals } from '../posting/refusals.js';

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
  handler: enterReading,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});

/** Rule 153. */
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
  // The last replacement, and the newest reading below, so that nobody replaces the meter a second time without knowing (rule 153).
  preflight: {
    read: { url: '/api/v1/data/erp_meter_reading?equipment=${ctx.recordId}&new_meter=true&sort=-read_on,-entry&top=1&expand=created_by' },
    fields: [
      {
        path: 'records',
        label: 'Last Replacement',
        format: 'table',
        // Not a third one: The New Meter Shows was then below the edge of the dialog on a phone.
        columns: [{ path: 'created_at', label: 'Replaced At', format: 'datetime' }, { path: 'created_by.name', label: 'Replaced By' }],
      },
    ],
  },
  params: [
    {
      name: 'last_value',
      label: 'The Old Meter Shows',
      type: 'number',
      required: true,
      helpText: "Newest reading: {{ record.meter_value | default:'none' }} ({{ record.meter_read_on | default:'never read' }})",
    },
    { name: 'first_value', label: 'The New Meter Shows', type: 'number', required: true, defaultValue: 0 },
  ],
  successMessage: 'The meter of {{ record.name }} is replaced.',
  refreshAfter: true,
  refusals: refusals(...JOB_BUTTON_REFUSALS, 'METER_REPLACED_ALREADY', ...READING_REFUSALS),
  handler: replaceMeter,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});

/** Rule 154, for the reading that Finish wrote. */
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
  handler: correctReading,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
